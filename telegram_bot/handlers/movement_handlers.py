from telegram import Update
from telegram.ext import ContextTypes, ConversationHandler
from services.session_manager import session_manager
from utils.formatters import movement_emoji, transfer_accounts
from datetime import datetime
import os
from config import (
    MESSAGES,
    NEW_MOVEMENT_TYPE,
    NEW_MOVEMENT_ACCOUNT,
    NEW_MOVEMENT_AMOUNT,
    NEW_MOVEMENT_CATEGORY,
    NEW_MOVEMENT_NOTES,
    NEW_MOVEMENT_FILE
)

def require_login(func):
    """Decorador para verificar que el usuario esté logueado"""
    async def wrapper(update: Update, context: ContextTypes.DEFAULT_TYPE):
        user_id = update.effective_user.id
        
        if not session_manager.is_logged_in(user_id):
            await update.message.reply_text(MESSAGES['not_logged_in'])
            return ConversationHandler.END
        
        return await func(update, context)
    
    return wrapper

@require_login
async def new_movement_start(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Inicia el proceso de crear un movimiento"""
    await update.message.reply_text(
        "💰 *Nuevo Movimiento*\n\n"
        "¿Qué tipo de movimiento deseas registrar?\n\n"
        "1️⃣ Ingreso 📈\n"
        "2️⃣ Gasto 📉\n\n"
        "Responde con 1 o 2, o /cancelar para abortar.\n\n"
        "Para mover dinero entre tus cuentas usa /mover.",
        parse_mode='Markdown'
    )
    return NEW_MOVEMENT_TYPE

@require_login
async def new_movement_type(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Recibe el tipo de movimiento"""
    tipo_input = update.message.text.strip()
    
    if tipo_input == '1':
        context.user_data['new_movement_tipo'] = 'ingreso'
        tipo_text = 'Ingreso 📈'
    elif tipo_input == '2':
        context.user_data['new_movement_tipo'] = 'retirada'
        tipo_text = 'Gasto 📉'
    else:
        await update.message.reply_text(
            "❌ Opción inválida. Responde con 1 (Ingreso) o 2 (Gasto)."
        )
        return NEW_MOVEMENT_TYPE
    
    # Obtener cuentas del usuario
    user_id = update.effective_user.id
    api = session_manager.get_api_client(user_id)
    
    try:
        response = api.get_accounts()
        accounts = response['data']['cuentas']
        
        if not accounts:
            await update.message.reply_text(
                "❌ No tienes cuentas registradas.\n"
                "Crea una cuenta desde la aplicación web primero."
            )
            return ConversationHandler.END
        
        context.user_data['accounts'] = accounts
        
        # Mostrar cuentas disponibles
        message = f"Tipo seleccionado: *{tipo_text}*\n\n"
        message += "Selecciona la cuenta:\n\n"
        
        for i, account in enumerate(accounts, 1):
            tipo_emoji = '💵' if account['tipo'] == 'efectivo' else '🏦'
            message += f"{i}. {tipo_emoji} {account['nombre']}\n"
        
        message += "\nResponde con el número de la cuenta."
        
        await update.message.reply_text(message, parse_mode='Markdown')
        return NEW_MOVEMENT_ACCOUNT
        
    except Exception as e:
        await update.message.reply_text(f"❌ Error: {str(e)}")
        return ConversationHandler.END

@require_login
async def new_movement_account(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Recibe la cuenta seleccionada"""
    account_input = update.message.text.strip()
    
    if not account_input.isdigit():
        await update.message.reply_text(
            "❌ Por favor, responde con el número de la cuenta."
        )
        return NEW_MOVEMENT_ACCOUNT
    
    index = int(account_input) - 1
    accounts = context.user_data.get('accounts', [])
    
    if index < 0 or index >= len(accounts):
        await update.message.reply_text(
            f"❌ Número inválido. Tienes {len(accounts)} cuenta(s)."
        )
        return NEW_MOVEMENT_ACCOUNT
    
    selected_account = accounts[index]
    context.user_data['new_movement_cuenta'] = selected_account['id']
    context.user_data['new_movement_cuenta_nombre'] = selected_account['nombre']
    
    await update.message.reply_text(
        f"Cuenta seleccionada: *{selected_account['nombre']}*\n\n"
        "Ahora ingresa la cantidad (solo números):\n"
        "Ejemplo: 50.00",
        parse_mode='Markdown'
    )
    return NEW_MOVEMENT_AMOUNT

@require_login
async def new_movement_amount(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Recibe la cantidad del movimiento"""
    amount_input = update.message.text.strip().replace(',', '.')
    
    try:
        amount = float(amount_input)
        if amount <= 0:
            raise ValueError("La cantidad debe ser mayor a 0")
        
        context.user_data['new_movement_cantidad'] = amount
    except ValueError:
        await update.message.reply_text(
            "❌ Cantidad inválida. Ingresa un número positivo.\n"
            "Ejemplo: 50.00"
        )
        return NEW_MOVEMENT_AMOUNT

    # Categorías que sirven para este tipo (las suyas y las de 'ambos')
    tipo = context.user_data['new_movement_tipo']
    try:
        api = session_manager.get_api_client(update.effective_user.id)
        categorias = [
            c for c in api.get_categories()['data']['categorias']
            if c['tipo'] in (tipo, 'ambos')
        ]
    except Exception:
        categorias = []  # Sin categorías disponibles: se guarda sin categoría

    context.user_data['new_movement_categorias'] = categorias
    context.user_data['new_movement_categoria'] = None

    if not categorias:
        await update.message.reply_text(
            f"Cantidad: *€{amount:.2f}*\n\n" + NOTES_PROMPT,
            parse_mode='Markdown'
        )
        return NEW_MOVEMENT_NOTES

    message = f"Cantidad: *€{amount:.2f}*\n\nElige una categoría (opcional):\n\n"
    for i, categoria in enumerate(categorias, 1):
        message += f"{i}. {categoria['nombre']}\n"
    message += "\nResponde con el número, o /omitir para dejarlo sin categoría."

    await update.message.reply_text(message, parse_mode='Markdown')
    return NEW_MOVEMENT_CATEGORY


NOTES_PROMPT = (
    "¿Deseas agregar notas? (opcional)\n\n"
    "Escribe las notas o envía /omitir para continuar."
)


@require_login
async def new_movement_category(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Recibe la categoría (número de la lista) o /omitir"""
    texto = update.message.text.strip()
    categorias = context.user_data.get('new_movement_categorias', [])

    if texto == '/omitir':
        elegida = None
    elif texto.isdigit() and 1 <= int(texto) <= len(categorias):
        elegida = categorias[int(texto) - 1]
    else:
        await update.message.reply_text(
            f"❌ Responde con un número del 1 al {len(categorias)}, o /omitir."
        )
        return NEW_MOVEMENT_CATEGORY

    context.user_data['new_movement_categoria'] = elegida['id'] if elegida else None
    context.user_data['new_movement_categoria_nombre'] = elegida['nombre'] if elegida else None

    cabecera = f"Categoría: *{elegida['nombre']}*\n\n" if elegida else "Sin categoría.\n\n"
    await update.message.reply_text(cabecera + NOTES_PROMPT, parse_mode='Markdown')
    return NEW_MOVEMENT_NOTES

@require_login
async def new_movement_notes(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Recibe las notas del movimiento"""
    if update.message.text == '/omitir':
        context.user_data['new_movement_notas'] = ''
    else:
        context.user_data['new_movement_notas'] = update.message.text.strip()[:1000]
    
    await update.message.reply_text(
        "¿Deseas adjuntar un archivo? (PDF o imagen)\n\n"
        "Envía el archivo o /omitir para finalizar."
    )
    return NEW_MOVEMENT_FILE

class UnsupportedAttachment(Exception):
    """El archivo enviado no es PDF ni imagen"""


async def download_attachment(update: Update):
    """Descarga a /tmp el documento o la foto del mensaje y devuelve su ruta,
    o None si el mensaje no trae archivo (p. ej. /omitir).
    Lanza UnsupportedAttachment si no es PDF ni imagen."""
    user_id = update.effective_user.id

    if update.message.document:
        doc = update.message.document
        file = await doc.get_file()

        # Obtener extensión del nombre original que envió el usuario
        original_name = doc.file_name or ''
        extension = os.path.splitext(original_name)[1].lower()

        # Si no viene nombre o extensión, deducir por mime_type
        if not extension:
            mime_to_ext = {
                'application/pdf': '.pdf',
                'image/jpeg': '.jpg',
                'image/png': '.png',
                'image/gif': '.gif',
                'image/webp': '.webp',
            }
            extension = mime_to_ext.get(doc.mime_type, '')

        allowed_extensions = ['.pdf', '.jpg', '.jpeg', '.png', '.gif', '.webp']
        if extension not in allowed_extensions:
            raise UnsupportedAttachment()

        file_path = f'/tmp/telegram_bot_{user_id}_{file.file_id}{extension}'
        await file.download_to_drive(file_path)
        return file_path

    if update.message.photo:
        file = await update.message.photo[-1].get_file()
        file_path = f'/tmp/telegram_bot_{user_id}_{file.file_id}.jpg'
        await file.download_to_drive(file_path)
        return file_path

    return None


@require_login
async def new_movement_file(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Recibe el archivo adjunto o finaliza sin él"""
    user_id = update.effective_user.id
    api = session_manager.get_api_client(user_id)

    try:
        file_path = await download_attachment(update)
    except UnsupportedAttachment:
        await update.message.reply_text(
            "❌ Tipo de archivo no soportado. Solo se permiten PDF e imágenes "
            "(JPG, PNG, GIF, WEBP).\n\nUsa /nuevo para intentar de nuevo."
        )
        return ConversationHandler.END

    # Crear movimiento
    try:
        data = {
            'tipo': context.user_data['new_movement_tipo'],
            'id_cuenta': context.user_data['new_movement_cuenta'],
            'cantidad': context.user_data['new_movement_cantidad'],
            'notas': context.user_data['new_movement_notas'],
            'id_categoria': context.user_data.get('new_movement_categoria') or '',
            'fecha_movimiento': datetime.now().strftime('%Y-%m-%d %H:%M:00')  # Fecha con hora
        }
        
        response = api.create_movement(data, file_path)
        
        # Limpiar archivo temporal
        if file_path and os.path.exists(file_path):
            os.remove(file_path)
        
        tipo_emoji = '📈' if data['tipo'] == 'ingreso' else '📉'
        tipo_text = 'Ingreso' if data['tipo'] == 'ingreso' else 'Gasto'
        
        await update.message.reply_text(
            f"✅ *{tipo_text} registrado exitosamente!*\n\n"
            f"{tipo_emoji} Cantidad: €{data['cantidad']:.2f}\n"
            f"Cuenta: {context.user_data['new_movement_cuenta_nombre']}\n"
            + (f"Categoría: {context.user_data['new_movement_categoria_nombre']}\n"
               if context.user_data.get('new_movement_categoria_nombre') else "")
            + "\nUsa /movimientos para ver tu historial.",
            parse_mode='Markdown'
        )
        
        # Limpiar datos de contexto
        for key in list(context.user_data.keys()):
            if key.startswith('new_movement_'):
                del context.user_data[key]
        
        return ConversationHandler.END
        
    except Exception as e:
        if file_path and os.path.exists(file_path):
            os.remove(file_path)
        
        await update.message.reply_text(
            f"❌ Error al crear movimiento: {str(e)}\n\n"
            "Usa /nuevo para intentar de nuevo."
        )
        return ConversationHandler.END

@require_login
async def delete_movement_command(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Comando /eliminar [id] - Elimina un movimiento"""
    user_id = update.effective_user.id
    api = session_manager.get_api_client(user_id)
    
    if not context.args or not context.args[0].isdigit():
        await update.message.reply_text(
            "Uso: /eliminar [ID]\n"
            "Ejemplo: /eliminar 123\n\n"
            "Usa /movimientos para ver los IDs."
        )
        return
    
    movement_id = int(context.args[0])
    
    try:
        # Verificar que el movimiento existe y pertenece al usuario
        movement_response = api.get_movement(movement_id)
        movement = movement_response['data']['movimiento']
        
        # Confirmar eliminación
        tipo_emoji = movement_emoji(movement)
        cantidad = float(movement['cantidad']) if isinstance(movement['cantidad'], str) else movement['cantidad']

        if movement.get('id_transferencia'):
            await update.message.reply_text(
                f"⚠️ ¿Estás seguro de eliminar este movimiento de dinero?\n\n"
                f"{tipo_emoji} ID: {movement_id}\n"
                f"Cantidad: €{cantidad:.2f}\n"
                f"Cuentas: {transfer_accounts(movement)}\n\n"
                "Se eliminarán la salida y la entrada, y se actualizará el balance de las dos cuentas.\n\n"
                "Responde SI para confirmar o NO para cancelar."
            )
        else:
            await update.message.reply_text(
                f"⚠️ ¿Estás seguro de eliminar este movimiento?\n\n"
                f"{tipo_emoji} ID: {movement_id}\n"
                f"Cantidad: €{cantidad:.2f}\n"
                f"Cuenta: {movement.get('cuenta_nombre', 'N/A')}\n\n"
                "Responde SI para confirmar o NO para cancelar."
            )
        
        context.user_data['delete_movement_id'] = movement_id
        
    except Exception as e:
        await update.message.reply_text(f"❌ Error: {str(e)}")

@require_login
async def confirm_delete_movement(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Confirma la eliminación del movimiento"""
    user_id = update.effective_user.id
    api = session_manager.get_api_client(user_id)
    
    response = update.message.text.strip().upper()
    movement_id = context.user_data.get('delete_movement_id')
    
    if not movement_id:
        return
    
    if response == 'SI':
        try:
            api.delete_movement(movement_id)
            await update.message.reply_text(
                f"✅ Movimiento {movement_id} eliminado correctamente.\n"
                "El balance se ha actualizado automáticamente gracias a los triggers de la base de datos."
            )
        except Exception as e:
            await update.message.reply_text(f"❌ Error: {str(e)}")
    else:
        await update.message.reply_text("❌ Eliminación cancelada.")
    
    if 'delete_movement_id' in context.user_data:
        del context.user_data['delete_movement_id']

@require_login
async def edit_movement_command(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Comando /editar [id] - Editar un movimiento (no implementado aún)"""
    await update.message.reply_text(
        "⚠️ La función de editar movimientos desde Telegram aún no está implementada.\n\n"
        "Por ahora, usa la aplicación web para editar movimientos.\n\n"
        "Comandos disponibles:\n"
        "/nuevo - Crear movimiento\n"
        "/eliminar [ID] - Eliminar movimiento\n"
        "/movimientos - Ver movimientos"
    )