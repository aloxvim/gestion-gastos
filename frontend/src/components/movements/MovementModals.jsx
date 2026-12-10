import { useState, useEffect } from 'react';
import { Modal } from '../common/Modal';
import { Button } from '../common/Button';
import { Input } from '../common/Input';
import { Select } from '../common/Select';
import { Paperclip, Upload, X } from 'lucide-react';
import { movementsAPI, openAttachment } from '../../services/api';
import toast from 'react-hot-toast';
import { BudgetHint } from '../budgets/BudgetHint';
import { useAuth } from '../../contexts/AuthContext';

// Tamaño máximo de un backup a importar. Debe coincidir con upload_max_filesize
// (backend/apache-config.conf) y no superar client_max_body_size (frontend/nginx.conf).
const MAX_IMPORT_MB = 256;

// ============================================
// MovementModal Component
// ============================================
// Primera cuenta distinta de la indicada (destino por defecto al mover dinero)
const otherAccountId = (accounts, accountId) =>
  accounts.find((acc) => String(acc.id) !== String(accountId))?.id || '';

export const MovementModal = ({ isOpen, onClose, onSuccess, accounts, categories = [], movement = null, defaultType = 'ingreso' }) => {
  const isEdit = !!movement;
  // "Mover dinero" se guarda como retirada (origen) + ingreso (destino) enlazados
  const isEditingTransfer = isEdit && !!movement.id_transferencia;
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    tipo: 'ingreso',
    id_cuenta: '',
    id_cuenta_destino: '',
    id_categoria: '',
    cantidad: '',
    notas: '',
    fecha_movimiento: new Date().toISOString().slice(0, 10),
    hora_movimiento: new Date().toTimeString().slice(0, 5),
  });
  const [file, setFile] = useState(null);
  const [currentAttachment, setCurrentAttachment] = useState(null);
  const isTransfer = formData.tipo === 'transferencia';
  // Movimiento que guarda el adjunto: él mismo, o su pareja si es la entrada de un "mover dinero"
  const attachmentMovementId = movement && !movement.adjunto && movement.contraparte_adjunto
    ? movement.contraparte_id
    : movement?.id;

  useEffect(() => {
    if (movement) {
      // En un "mover dinero" id_cuenta es el origen e id_cuenta_destino el destino,
      // sea cual sea la parte del par que se está editando
      const [origen, destino] = movement.tipo === 'retirada'
        ? [movement.id_cuenta, movement.contraparte_id_cuenta]
        : [movement.contraparte_id_cuenta, movement.id_cuenta];

      setFormData({
        tipo: movement.id_transferencia ? 'transferencia' : movement.tipo,
        id_cuenta: movement.id_transferencia ? origen || '' : movement.id_cuenta,
        id_cuenta_destino: movement.id_transferencia ? destino || '' : '',
        id_categoria: movement.id_categoria || '',
        cantidad: movement.cantidad,
        notas: movement.notas || '',
        fecha_movimiento: movement.fecha_movimiento.slice(0, 10),
        hora_movimiento: movement.fecha_movimiento.slice(11, 16), // Extraer HH:MM
      });
      // En un "mover dinero" el adjunto se guarda en la salida; desde la entrada llega como contraparte_adjunto
      setCurrentAttachment(movement.adjunto || movement.contraparte_adjunto || null);
    } else {
      const origen = accounts[0]?.id || '';
      setFormData({
        // Mover dinero necesita al menos dos cuentas
        tipo: defaultType === 'transferencia' && accounts.length < 2 ? 'ingreso' : defaultType,
        id_cuenta: origen,
        id_cuenta_destino: otherAccountId(accounts, origen),
        id_categoria: '',
        cantidad: '',
        notas: '',
        fecha_movimiento: new Date().toISOString().slice(0, 10),
        hora_movimiento: new Date().toTimeString().slice(0, 5),
      });
      setCurrentAttachment(null);
      setFile(null);
    }
  }, [movement, accounts, isOpen, defaultType]);

  // Al elegir como origen la cuenta que estaba de destino, cambiar el destino
  const handleOriginChange = (value) => {
    setFormData((prev) => ({
      ...prev,
      id_cuenta: value,
      id_cuenta_destino: String(prev.id_cuenta_destino) === String(value)
        ? otherAccountId(accounts, value)
        : prev.id_cuenta_destino,
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (isTransfer) {
      await handleTransferSubmit();
      return;
    }

    setLoading(true);

    try {
      const formDataToSend = new FormData();
      formDataToSend.append('tipo', formData.tipo);
      formDataToSend.append('id_cuenta', formData.id_cuenta);
      formDataToSend.append('cantidad', formData.cantidad);
      formDataToSend.append('notas', formData.notas);
      // Vacía = sin categoría (al editar, la quita)
      formDataToSend.append('id_categoria', formData.id_categoria);
      formDataToSend.append('fecha_movimiento', `${formData.fecha_movimiento} ${formData.hora_movimiento}:00`);

      if (file) {
        formDataToSend.append('adjunto', file);
      }

      if (isEdit) {
        await movementsAPI.update(movement.id, formDataToSend);
      } else {
        await movementsAPI.create(formDataToSend);
      }
      toast.success(isEdit ? 'Movimiento actualizado' : 'Movimiento creado');
      onSuccess();
    } catch (error) {
      const message = error.response?.data?.message || 'Error al guardar';
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  const handleTransferSubmit = async () => {
    if (String(formData.id_cuenta) === String(formData.id_cuenta_destino)) {
      toast.error('La cuenta de origen y la de destino deben ser distintas');
      return;
    }

    setLoading(true);

    const formDataToSend = new FormData();
    formDataToSend.append('id_cuenta_origen', formData.id_cuenta);
    formDataToSend.append('id_cuenta_destino', formData.id_cuenta_destino);
    formDataToSend.append('cantidad', formData.cantidad);
    formDataToSend.append('notas', formData.notas);
    formDataToSend.append('fecha_movimiento', `${formData.fecha_movimiento} ${formData.hora_movimiento}:00`);
    if (file) {
      formDataToSend.append('adjunto', file);
    }

    try {
      if (isEdit) {
        await movementsAPI.update(movement.id, formDataToSend);
        toast.success('Movimiento actualizado');
      } else {
        await movementsAPI.createTransfer(formDataToSend);
        toast.success('Dinero movido');
      }
      onSuccess();
    } catch (error) {
      const message = error.response?.data?.message || 'Error al guardar';
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  const accountOptions = accounts.map((acc) => ({
    value: acc.id,
    label: acc.nombre,
  }));

  // Un ingreso/gasto existente no se puede convertir en "mover dinero" ni al revés
  const typeOptions = isEditingTransfer
    ? [{ value: 'transferencia', label: '⇄ Mover dinero' }]
    : [
      { value: 'ingreso', label: '💰 Ingreso' },
      { value: 'retirada', label: '💸 Gasto' },
      ...(isEdit || accounts.length < 2 ? [] : [{ value: 'transferencia', label: '⇄ Mover dinero' }]),
    ];

  const title = isTransfer
    ? (isEdit ? 'Editar Movimiento de Dinero' : 'Mover Dinero')
    : (isEdit ? 'Editar Movimiento' : 'Nuevo Movimiento');

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      size="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {isTransfer ? (
          <>
            <Select
              label="Tipo"
              value={formData.tipo}
              onChange={(e) => setFormData({ ...formData, tipo: e.target.value })}
              options={typeOptions}
              disabled={isEditingTransfer}
              required
            />
            <div className="grid grid-cols-2 gap-4">
              <Select
                label="Desde"
                value={formData.id_cuenta}
                onChange={(e) => handleOriginChange(e.target.value)}
                options={accountOptions}
                required
              />
              <Select
                label="Hacia"
                value={formData.id_cuenta_destino}
                onChange={(e) => setFormData({ ...formData, id_cuenta_destino: e.target.value })}
                options={accountOptions.filter((acc) => String(acc.value) !== String(formData.id_cuenta))}
                required
              />
            </div>
            <p className="text-xs text-gray-500 -mt-2">
              El dinero sale de una cuenta y entra en la otra. No cuenta como ingreso ni como gasto.
            </p>
          </>
        ) : (
          <div className="grid grid-cols-2 gap-4">
            <Select
              label="Tipo"
              value={formData.tipo}
              onChange={(e) => {
                const tipo = e.target.value;
                setFormData((prev) => ({
                  ...prev,
                  tipo,
                  id_cuenta_destino: String(prev.id_cuenta_destino) === String(prev.id_cuenta)
                    ? otherAccountId(accounts, prev.id_cuenta)
                    : prev.id_cuenta_destino,
                }));
              }}
              options={typeOptions}
              required
            />

            <Select
              label="Cuenta"
              value={formData.id_cuenta}
              onChange={(e) => setFormData({ ...formData, id_cuenta: e.target.value })}
              options={accountOptions}
              required
            />
          </div>
        )}

        {!isTransfer && (
          <Select
            label="Categoría (opcional)"
            value={formData.id_categoria}
            onChange={(e) => setFormData({ ...formData, id_categoria: e.target.value })}
            options={[
              { value: '', label: 'Sin categoría' },
              ...categories.map((cat) => ({
                value: cat.id,
                label: cat.nombre,
              })),
            ]}
          />
        )}

        <Input
          label="Cantidad"
          type="number"
          step="0.01"
          min="0.01"
          value={formData.cantidad}
          onChange={(e) => setFormData({ ...formData, cantidad: e.target.value })}
          placeholder="0.00"
          required
        />

        {/* Cómo quedaría el presupuesto de la categoría con este gasto */}
        <BudgetHint
          isOpen={isOpen}
          tipo={formData.tipo}
          idCategoria={formData.id_categoria}
          cantidad={formData.cantidad}
          fecha={formData.fecha_movimiento}
          account={accounts.find((acc) => String(acc.id) === String(formData.id_cuenta))}
          accounts={accounts}
          movement={movement}
        />

        <Input
          label="Fecha"
          type="date"
          value={formData.fecha_movimiento}
          onChange={(e) => setFormData({ ...formData, fecha_movimiento: e.target.value })}
          required
        />

        <Input
          label="Hora"
          type="time"
          value={formData.hora_movimiento}
          onChange={(e) => setFormData({ ...formData, hora_movimiento: e.target.value })}
          required
        />

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Notas (opcional)
          </label>
          <textarea
            className="input"
            value={formData.notas}
            onChange={(e) => setFormData({ ...formData, notas: e.target.value })}
            placeholder="Describe este movimiento..."
            rows="3"
            maxLength="1000"
          />
          <p className="mt-1 text-xs text-gray-500">
            {formData.notas.length}/1000 caracteres
          </p>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Archivo adjunto (opcional)
          </label>

          {/* Mostrar adjunto actual si existe */}
          {isEdit && currentAttachment && !file && (
            <div className="mb-3 p-3 bg-gray-50 rounded-lg border border-gray-200">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Paperclip size={18} className="text-gray-500" />
                  <button
                    type="button"
                    onClick={() =>
                      openAttachment(attachmentMovementId).catch(() =>
                        toast.error('No se pudo abrir el archivo adjunto')
                      )
                    }
                    className="text-sm text-primary-600 hover:text-primary-800 underline"
                  >
                    Ver archivo actual
                  </button>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    if (window.confirm('¿Eliminar el archivo adjunto? Esta acción no se puede deshacer.')) {
                      try {
                        await movementsAPI.deleteAttachment(attachmentMovementId);
                        setCurrentAttachment(null);
                        toast.success('Archivo eliminado');
                      } catch (error) {
                        toast.error('Error al eliminar archivo');
                      }
                    }
                  }}
                  className="px-3 py-1 text-sm text-red-600 hover:text-red-800 hover:bg-red-50 rounded"
                >
                  Eliminar
                </button>
              </div>
            </div>
          )}

          <div className="mt-1 flex items-center gap-3">
            <input
              type="file"
              onChange={(e) => setFile(e.target.files[0])}
              accept=".pdf,.jpg,.jpeg,.png,.gif,.webp"
              className="hidden"
              id="file-upload"
            />
            <label
              htmlFor="file-upload"
              className="cursor-pointer inline-flex items-center gap-2 px-4 py-2 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 bg-surface hover:bg-gray-50"
            >
              <Paperclip size={18} />
              {isEdit && currentAttachment ? 'Reemplazar archivo' : 'Seleccionar archivo'}
            </label>
            {file && (
              <div className="flex items-center gap-2">
                <span className="text-sm text-gray-600">{file.name}</span>
                <button
                  type="button"
                  onClick={() => setFile(null)}
                  className="text-red-600 hover:text-red-800"
                >
                  <X size={18} />
                </button>
              </div>
            )}
          </div>
          <p className="mt-1 text-xs text-gray-500">
            PDF o imágenes (JPG, PNG, GIF, WEBP). Máximo 5 MB.
          </p>
        </div>

        <div className="flex gap-3 pt-4 border-t border-gray-200">
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            className="flex-1"
          >
            Cancelar
          </Button>
          <Button type="submit" loading={loading} className="flex-1">
            {isEdit ? 'Actualizar' : 'Crear'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};

// ============================================
// ImportModal Component
// ============================================
export const ImportModal = ({ isOpen, onClose, onSuccess }) => {
  const { user } = useAuth();
  // Las categorías y etiquetas son comunes a todos: solo el propietario puede
  // crear al importar las que no existan
  const isOwner = user?.rol === 'propietario';
  const [crearFaltantes, setCrearFaltantes] = useState(true);
  const [loading, setLoading] = useState(false);
  const [file, setFile] = useState(null);
  const [fileType, setFileType] = useState('json');
  const [result, setResult] = useState(null);
  const [uploadProgress, setUploadProgress] = useState(null);

  const handleFileChange = (e) => {
    const selectedFile = e.target.files[0];
    if (selectedFile) {
      if (selectedFile.size > MAX_IMPORT_MB * 1024 * 1024) {
        const sizeMB = (selectedFile.size / 1024 / 1024).toFixed(1);
        toast.error(`El archivo pesa ${sizeMB} MB y el máximo es ${MAX_IMPORT_MB} MB`);
        e.target.value = '';
        return;
      }
      setFile(selectedFile);
      setResult(null); // Limpiar resultados previos
      const ext = selectedFile.name.split('.').pop().toLowerCase();
      setFileType(ext === 'csv' ? 'csv' : 'json');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!file) {
      toast.error('Selecciona un archivo');
      return;
    }

    setLoading(true);
    setResult(null);
    setUploadProgress(0);

    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('crear_faltantes', isOwner && crearFaltantes ? '1' : '0');

      const onUploadProgress = (event) => {
        if (event.total) {
          setUploadProgress(Math.round((event.loaded * 100) / event.total));
        }
      };

      let response;
      if (fileType === 'csv') {
        response = await movementsAPI.importCSV(formData, onUploadProgress);
      } else {
        response = await movementsAPI.import(formData, onUploadProgress);
      }

      const data = response.data.data;
      setResult(data);

      if (data.imported > 0) {
        toast.success(`${data.imported} movimientos importados`);
        if (data.errors.length === 0) {
          setTimeout(() => {
            onSuccess();
          }, 2000);
        }
      } else {
        toast.error('No se pudo importar ningún movimiento');
      }
    } catch (error) {
      // Si el archivo supera client_max_body_size, nginx responde 413 con HTML (sin message)
      const message = error.response?.data?.message
        || (error.response?.status === 413
          ? `El archivo es demasiado grande (máximo ${MAX_IMPORT_MB} MB)`
          : 'Error al importar');
      toast.error(message);
    } finally {
      setLoading(false);
      setUploadProgress(null);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Importar Backup"
      size="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Advertencia de seguridad */}
        <div className="bg-yellow-50 border-l-4 border-yellow-400 p-4">
          <div className="flex">
            <div className="flex-shrink-0">
              <svg className="h-5 w-5 text-yellow-400" viewBox="0 0 20 20" fill="currentColor">
                <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
              </svg>
            </div>
            <div className="ml-3">
              <h3 className="text-sm font-medium text-yellow-800">
                ⚠️ Importante: Prevención de duplicados
              </h3>
              <div className="mt-2 text-sm text-yellow-700">
                <ul className="list-disc list-inside space-y-1">
                  <li><strong>No puedes importar un backup en la misma cuenta</strong> donde fue creado</li>
                  <li>El backup está diseñado para <strong>restaurar en un usuario diferente</strong></li>
                  <li>Si las cuentas no existen, se crearán automáticamente</li>
                  <li>Si ya existen cuentas con el mismo nombre, se usarán las existentes</li>
                </ul>
              </div>
            </div>
          </div>
        </div>

        {/* Información del formato */}
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
          <h4 className="font-medium text-blue-900 mb-2 flex items-center gap-2">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            Información del Backup
          </h4>
          <ul className="text-sm text-blue-800 space-y-1 list-disc list-inside">
            <li>Formato: JSON v2.0 con estructura completa</li>
            <li>Incluye: cuentas (con su etiqueta), movimientos (con su categoría) y presupuestos</li>
            <li>Adjuntos: Se restauran automáticamente</li>
            <li>Balance: Se recalcula automáticamente</li>
          </ul>
        </div>

        {/* Selector de archivo */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Archivo de Backup (JSON)
          </label>
          <div className="mt-1">
            <input
              type="file"
              onChange={handleFileChange}
              accept=".json"
              className="hidden"
              id="import-file"
            />
            <label
              htmlFor="import-file"
              className="cursor-pointer flex items-center justify-center gap-2 w-full px-4 py-8 border-2 border-dashed border-gray-300 rounded-lg hover:border-primary-500 hover:bg-primary-50 transition-all"
            >
              <Upload size={24} className="text-gray-400" />
              <div className="text-center">
                <p className="text-sm font-medium text-gray-700">
                  {file ? file.name : 'Selecciona un archivo JSON'}
                </p>
                <p className="text-xs text-gray-500 mt-1">
                  {file
                    ? `${(file.size / 1024 / 1024).toFixed(1)} MB`
                    : `O arrastra y suelta aquí (máximo ${MAX_IMPORT_MB} MB)`}
                </p>
              </div>
            </label>
          </div>
        </div>

        {/* Categorías y etiquetas que falten: solo el propietario las puede crear */}
        {isOwner ? (
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={crearFaltantes}
              onChange={(e) => setCrearFaltantes(e.target.checked)}
              className="mt-1 h-4 w-4 rounded border-gray-300 text-primary-600 focus:ring-primary-500"
            />
            <span>
              <span className="block text-sm font-medium text-gray-900">Crear las categorías y etiquetas que no existan</span>
              <span className="block text-xs text-gray-600 mt-0.5">
                Si la copia usa alguna que aquí no está, se crea (son comunes a todos los usuarios). Desmárcalo para importar sin ellas.
              </span>
            </span>
          </label>
        ) : (
          <p className="text-xs text-gray-500">
            Si la copia usa categorías o etiquetas que aquí no existen, se importará sin ellas y te diremos cuáles faltan, para que se las pidas al propietario.
          </p>
        )}

        {/* Progreso: con backups grandes la subida y el procesado tardan */}
        {uploadProgress !== null && (
          <div>
            <div className="flex justify-between text-sm text-gray-600 mb-1">
              <span>
                {uploadProgress < 100
                  ? 'Subiendo archivo…'
                  : 'Procesando en el servidor, puede tardar unos minutos…'}
              </span>
              <span>{uploadProgress}%</span>
            </div>
            <div className="w-full bg-gray-200 rounded-full h-2">
              <div
                className="bg-primary-600 h-2 rounded-full transition-all"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          </div>
        )}

        {/* Resultados de la importación */}
        {result && (
          <div className="space-y-3">
            {/* Éxito */}
            <div className="bg-green-50 border border-green-200 rounded-lg p-4">
              <p className="text-sm font-medium text-green-900 mb-2">
                ✅ Importación completada
              </p>
              <ul className="text-sm text-green-800 space-y-1">
                <li>• <strong>{result.imported}</strong> movimientos importados</li>
                {result.cuentas_creadas && result.cuentas_creadas.length > 0 && (
                  <li>• <strong>{result.cuentas_creadas.length}</strong> cuentas creadas: {result.cuentas_creadas.join(', ')}</li>
                )}
                {result.cuentas_existentes && result.cuentas_existentes.length > 0 && (
                  <li>• <strong>{result.cuentas_existentes.length}</strong> cuentas existentes usadas: {result.cuentas_existentes.join(', ')}</li>
                )}
                {result.presupuestos_importados > 0 && (
                  <li>• <strong>{result.presupuestos_importados}</strong> presupuestos importados</li>
                )}
                {result.presupuestos_existentes > 0 && (
                  <li>• <strong>{result.presupuestos_existentes}</strong> presupuestos ya existían y se han dejado como estaban</li>
                )}
                {result.creadas?.categorias?.length > 0 && (
                  <li>• Categorías creadas: {result.creadas.categorias.join(', ')}</li>
                )}
                {result.creadas?.etiquetas?.length > 0 && (
                  <li>• Etiquetas creadas: {result.creadas.etiquetas.join(', ')}</li>
                )}
              </ul>
            </div>

            {/* Errores */}
            {result.errors && result.errors.length > 0 && (
              <div className="bg-red-50 border border-red-200 rounded-lg p-4">
                <p className="text-sm font-medium text-red-900 mb-2">
                  ⚠️ {result.errors.length} advertencias/errores:
                </p>
                <ul className="text-xs text-red-800 space-y-1 max-h-32 overflow-y-auto">
                  {result.errors.map((error, index) => (
                    <li key={index} className="break-words">{error}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* Botones de acción */}
        <div className="flex gap-3 pt-4 border-t border-gray-200">
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setFile(null);
              setResult(null);
              onClose();
            }}
            className="flex-1"
          >
            {result ? 'Cerrar' : 'Cancelar'}
          </Button>
          {!result && (
            <Button type="submit" loading={loading} disabled={!file} className="flex-1">
              <Upload size={20} className="mr-2" />
              Importar Backup
            </Button>
          )}
        </div>
      </form>
    </Modal>
  );
};