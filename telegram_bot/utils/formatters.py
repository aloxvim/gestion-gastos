from datetime import datetime
from typing import Dict, List

from telegram.helpers import escape_markdown


def md(texto) -> str:
    """Escapa un texto del usuario (nombre de cuenta, nota, categoría...) para
    los mensajes con parse_mode='Markdown'. Sin esto, un _ o un * sin pareja
    (p. ej. una nota "recibo_luz" o el usuario "juan_perez") hace que Telegram
    rechace el mensaje entero."""
    return escape_markdown(str(texto), version=1)


def format_money(amount, currency: str = 'EUR') -> str:
    """Formatea cantidad de dinero"""
    # Asegurar que amount sea float
    if isinstance(amount, str):
        amount = float(amount)
    
    return f"{amount:,.2f} {currency}".replace(',', 'X').replace('.', ',').replace('X', '.')

def format_date(date_str: str) -> str:
    """Formatea fecha a formato legible (solo fecha, sin hora)"""
    try:
        dt = datetime.fromisoformat(date_str.replace('Z', '+00:00'))
        return dt.strftime('%d/%m/%Y')
    except:
        return date_str

def format_account(account: Dict) -> str:
    """Formatea información de una cuenta"""
    tipo_emoji = '💵' if account['tipo'] == 'efectivo' else '🏦'
    balance = format_money(account['balance'])
    
    msg = f"{tipo_emoji} *{md(account['nombre'])}*\n"
    msg += f"Balance: `{balance}`\n"
    
    if account.get('etiqueta_nombre'):
        msg += f"Etiqueta: {md(account['etiqueta_nombre'])}\n"
    
    if account.get('meta'):
        meta = format_money(account['meta'])
        msg += f"Meta: {meta}\n"
        
        if account.get('progreso_meta'):
            progreso = account['progreso_meta']
            porcentaje = float(progreso['porcentaje']) if isinstance(progreso['porcentaje'], str) else progreso['porcentaje']
            msg += f"Progreso: {porcentaje:.1f}%\n"
    
    return msg

def transfer_accounts(movement: Dict) -> str:
    """En un "mover dinero", devuelve 'Origen → Destino'.
    El movimiento puede ser cualquiera de las dos partes del par."""
    own = movement.get('cuenta_nombre', 'N/A')
    other = movement.get('contraparte_nombre') or 'Cuenta eliminada'
    return f"{own} → {other}" if movement['tipo'] == 'retirada' else f"{other} → {own}"

def movement_emoji(movement: Dict) -> str:
    """Emoji del tipo de movimiento (ingreso, gasto o mover dinero)"""
    if movement.get('id_transferencia'):
        return '🔄'
    return '📈' if movement['tipo'] == 'ingreso' else '📉'

def format_movement(movement: Dict) -> str:
    """Formatea información de un movimiento"""
    tipo_emoji = movement_emoji(movement)
    if movement.get('id_transferencia'):
        tipo_text = 'Mover dinero'
    else:
        tipo_text = 'Ingreso' if movement['tipo'] == 'ingreso' else 'Gasto'

    cantidad = format_money(movement['cantidad'])
    fecha = format_date(movement['fecha_movimiento'])

    msg = f"{tipo_emoji} *{tipo_text}*\n"
    msg += f"ID: `{movement['id']}`\n"
    if movement.get('id_transferencia'):
        msg += f"Cuentas: {transfer_accounts(movement)}\n"
    else:
        msg += f"Cuenta: {movement.get('cuenta_nombre', 'N/A')}\n"
    msg += f"Cantidad: `{cantidad}`\n"
    msg += f"Fecha: {fecha}\n"
    if movement.get('categoria_nombre'):
        msg += f"Categoría: {md(movement['categoria_nombre'])}\n"
    
    if movement.get('notas'):
        msg += f"Notas: {md(movement['notas'][:100])}\n"
    
    if movement.get('adjunto') or movement.get('contraparte_adjunto'):
        msg += f"📎 Archivo adjunto\n"
    
    return msg

def format_accounts_list(accounts: List[Dict]) -> str:
    """Formatea lista de cuentas"""
    if not accounts:
        return "No tienes cuentas registradas."
    
    msg = "💰 *Tus cuentas:*\n\n"
    
    for i, account in enumerate(accounts, 1):
        tipo_emoji = '💵' if account['tipo'] == 'efectivo' else '🏦'
        balance = format_money(account['balance'])
        msg += f"{i}. {tipo_emoji} {md(account['nombre'])}: `{balance}`\n"
    
    return msg

def format_movements_list(movements: List[Dict]) -> str:
    """Formatea lista de movimientos con fecha y descripción"""
    if not movements:
        return "No hay movimientos registrados."
    
    msg = "📊 *Últimos movimientos:*\n\n"
    
    for movement in movements:
        tipo_emoji = movement_emoji(movement)
        cantidad = format_money(movement['cantidad'])
        fecha = format_date(movement['fecha_movimiento'])

        # Línea principal con tipo, cantidad y cuenta (o cuentas, si es mover dinero)
        if movement.get('id_transferencia'):
            cuentas = transfer_accounts(movement)
        else:
            cuentas = movement.get('cuenta_nombre', 'N/A')
        msg += f"{tipo_emoji} *{cantidad}* - {md(cuentas)}\n"
        
        # Fecha, categoría e ID
        categoria = f" • 🏷 {md(movement['categoria_nombre'])}" if movement.get('categoria_nombre') else ""
        msg += f"📅 {fecha}{categoria} • ID: `{movement['id']}`\n"
        
        # Notas si existen
        if movement.get('notas'):
            notas_cortas = movement['notas'][:80]
            if len(movement['notas']) > 80:
                notas_cortas += '...'
            msg += f"💬 {md(notas_cortas)}\n"
        
        # Indicador de adjunto
        if movement.get('adjunto') or movement.get('contraparte_adjunto'):
            msg += f"📎 Con archivo adjunto\n"
        
        msg += "\n"
    
    return msg

def format_summary(summary: Dict) -> str:
    """Formatea resumen de cuentas"""
    balance_total = format_money(summary.get('balance_total', 0))
    total_cuentas = summary.get('total_cuentas', 0)
    
    msg = "💼 *Resumen Financiero*\n\n"
    msg += f"Balance Total: `{balance_total}`\n"
    msg += f"Cuentas: {total_cuentas}\n"
    
    return msg

def _totales(totales: Dict) -> str:
    """Totales por moneda ({'EUR': 12.5}) como texto"""
    if not totales:
        return format_money(0)
    return ' + '.join(format_money(c, m) for m, c in totales.items())

def _comparacion(actual: Dict, anterior: Dict) -> str:
    a, b = sum(actual.values()), sum(anterior.values())
    if b == 0:
        return ""
    pct = round((a - b) * 100 / abs(b))
    return f" ({'+' if pct > 0 else ''}{pct} %)"

def format_monthly_summary(resumen: Dict) -> str:
    """Formatea el resumen mensual (respuesta de /summary)"""
    act, ant = resumen['actual'], resumen['anterior']
    msg = f"🗓 *Resumen de {resumen['mes_nombre']}*\n\n"

    if resumen['num_movimientos'] == 0 and not resumen['cuentas']:
        return msg + "No hay movimientos ni cuentas en ese mes."

    msg += f"📈 Ingresos: `{_totales(act['ingresos'])}`{_comparacion(act['ingresos'], ant['ingresos'])}\n"
    msg += f"📉 Gastos: `{_totales(act['gastos'])}`{_comparacion(act['gastos'], ant['gastos'])}\n"
    msg += f"🐷 Ahorro: `{_totales(act['neto'])}`\n"
    msg += f"_Comparado con {resumen['mes_anterior_nombre']}_\n"

    for clave, titulo in (('ingresos_por_categoria', '📈 *Ingresos por categoría:*'),
                          ('gastos_por_categoria', '📉 *Gastos por categoría:*')):
        if resumen.get(clave):
            msg += f"\n{titulo}\n"
            for cat in resumen[clave]:
                msg += f"• {md(cat['nombre'])}: {_totales(cat['totales'])} ({cat['porcentaje']} %)\n"

    if resumen['cuentas']:
        msg += "\n💰 *Saldo a final de mes:*\n"
        for c in resumen['cuentas']:
            var = c['variacion']
            signo = '+' if var > 0 else ''
            msg += f"• {md(c['nombre'])}: `{format_money(c['saldo_final'], c['moneda'])}` ({signo}{format_money(var, c['moneda'])})\n"

    return msg
