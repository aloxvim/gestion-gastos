import { useState, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { userAPI, analysisAPI } from '../services/api';
import { Card } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { Input } from '../components/common/Input';
import { Badge } from '../components/common/Badge';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { Modal } from '../components/common/Modal';
import {
  User,
  Mail,
  Lock,
  Shield,
  Camera,
  Trash2,
  LogOut,
  Palette,
  Sun,
  Moon,
  Monitor,
  Sparkles,
  AlertTriangle,
  ExternalLink,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useTheme } from '../contexts/ThemeContext';
import { getBudgetPaceMarker, setBudgetPaceMarker } from '../utils/preferences';

// Appearance Tab (tema claro / oscuro / sistema)
const AppearanceTab = () => {
  const { theme, setTheme } = useTheme();
  const [paceMarker, setPaceMarker] = useState(getBudgetPaceMarker);

  const togglePaceMarker = (e) => {
    setPaceMarker(e.target.checked);
    setBudgetPaceMarker(e.target.checked);
  };

  const options = [
    { id: 'light', name: 'Claro', description: 'Fondo claro en toda la aplicación', icon: Sun },
    { id: 'dark', name: 'Oscuro', description: 'Fondo oscuro, más cómodo con poca luz', icon: Moon },
    { id: 'system', name: 'Sistema', description: 'Sigue la configuración de tu dispositivo', icon: Monitor },
  ];

  return (
    <>
    <Card>
      <h2 className="text-xl font-semibold text-gray-900 mb-1">Tema</h2>
      <p className="text-sm text-gray-600 mb-4">
        Elige cómo se ve la aplicación. La preferencia se guarda en este navegador.
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4" role="radiogroup" aria-label="Tema">
        {options.map((option) => {
          const selected = theme === option.id;
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => setTheme(option.id)}
              className={`flex flex-col items-start gap-2 p-4 rounded-lg border-2 text-left transition-colors ${selected
                ? 'border-primary-500 bg-primary-50'
                : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50'
                }`}
            >
              <option.icon size={24} className={selected ? 'text-primary-600' : 'text-gray-500'} />
              <span className="font-medium text-gray-900">{option.name}</span>
              <span className="text-sm text-gray-600">{option.description}</span>
            </button>
          );
        })}
      </div>
    </Card>

    <Card>
      <h2 className="text-xl font-semibold text-gray-900 mb-1">Presupuestos</h2>
      <label className="flex items-start gap-3 mt-3 cursor-pointer">
        <input
          type="checkbox"
          checked={paceMarker}
          onChange={togglePaceMarker}
          className="mt-1 h-4 w-4 rounded border-gray-300 text-primary-600 focus:ring-primary-500"
        />
        <span>
          <span className="block font-medium text-gray-900">Marcar en qué punto del mes estás</span>
          <span className="block text-sm text-gray-600 mt-1">
            Añade una marca azul a cada barra de presupuesto en el día de hoy. Por ejemplo, el día 15 queda a la
            mitad de la barra. Si lo gastado (la barra de color) pasa de la marca, vas más rápido de lo que da el
            presupuesto para el mes entero, aunque todavía no te hayas pasado. Se guarda en este navegador.
          </span>
        </span>
      </label>

      {/* Ejemplo: día 15, 80 % gastado */}
      <div className="mt-4 ml-7 max-w-sm" aria-hidden="true">
        <p className="text-xs text-gray-500 mb-1">Ejemplo a mitad de mes, con el 80 % gastado:</p>
        <div className="relative">
          <div className="h-2.5 bg-gray-100 rounded-full overflow-hidden">
            <div className="h-full rounded-full bg-yellow-500" style={{ width: '80%' }} />
          </div>
          <div className="absolute -top-1 -bottom-1 w-1 -ml-0.5 rounded-full bg-blue-600" style={{ left: '50%' }} />
        </div>
      </div>
    </Card>
    </>
  );
};

// AI Tab (clave API de Google AI Studio para sugerir categorías con IA)
const AITab = () => {
  const [config, setConfig] = useState(null);
  const [clave, setClave] = useState('');
  const [saving, setSaving] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);

  useEffect(() => {
    loadConfig();
  }, []);

  const loadConfig = async () => {
    try {
      const response = await analysisAPI.getConfig();
      setConfig(response.data.data.config);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Error al cargar la configuración');
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);

    try {
      await analysisAPI.saveKey({ clave: clave.trim() });
      setClave('');
      await loadConfig();
      toast.success('Clave API guardada');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Error al guardar la clave');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    try {
      await analysisAPI.deleteKey();
      await loadConfig();
      toast.success('Clave API eliminada');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Error al eliminar la clave');
    }
  };

  return (
    <div className="space-y-6">

      <Card>
        <h2 className="text-xl font-semibold text-gray-900 mb-1">
          Clave API de Google AI Studio
        </h2>
        <p className="text-sm text-gray-600 mb-4">
          «Sugerir categorías» (en Movimientos) usa Google Gemini para proponer una
          categoría a tus movimientos a partir de sus anotaciones. Puedes crear una clave gratuita en{' '}
          <a
            href="https://aistudio.google.com/apikey"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-primary-600 hover:underline"
          >
            Google AI Studio <ExternalLink size={14} />
          </a>
          .
        </p>

        {config?.clave_configurada && (
          <div className="flex items-center justify-between gap-4 p-4 mb-4 border border-gray-200 rounded-lg">
            <div>
              <p className="font-medium text-gray-900">Clave guardada</p>
              <p className="text-sm text-gray-600">
                <code>••••••••{config.clave_final}</code>
              </p>
            </div>
            <Button variant="danger" size="sm" onClick={() => setIsDeleteDialogOpen(true)}>
              <Trash2 size={16} />
            </Button>
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-4">
          <Input
            label={config?.clave_configurada ? 'Reemplazar clave' : 'Clave API'}
            type="password"
            value={clave}
            onChange={(e) => setClave(e.target.value)}
            placeholder="AIza... o AQ...."
            autoComplete="off"
            required
          />
          <Button type="submit" loading={saving} disabled={!clave.trim()}>
            Guardar clave
          </Button>
        </form>

        <p className="text-xs text-gray-500 mt-4">
          Al pedir sugerencias se envían a Google las anotaciones de tus movimientos sin
          categoría, pero no los importes, las fechas ni los nombres de tus cuentas. Con las claves
          gratuitas, Google puede usar lo que recibe para mejorar sus productos.
        </p>
        <p className="text-xs text-gray-500 mt-2">
          Las claves gratuitas tienen límites de uso y los modelos de Google a veces están
          saturados, así que las sugerencias pueden fallar de forma puntual. Normalmente basta
          con reintentarlo pasados unos minutos.
        </p>
      </Card>

      <ConfirmDialog
        isOpen={isDeleteDialogOpen}
        onClose={() => setIsDeleteDialogOpen(false)}
        onConfirm={handleDelete}
        title="Eliminar clave API"
        message="«Sugerir categorías» dejará de funcionar hasta que guardes otra clave."
        confirmText="Eliminar"
      />
    </div>
  );
};

// Role Request Tab (para usuarios que quieren ser admin)
const RoleRequestTab = ({ user }) => {
  const [loading, setLoading] = useState(false);

  const handleRequestAdmin = async () => {
    if (!confirm('¿Deseas solicitar permisos de administrador? El propietario revisará tu solicitud.')) {
      return;
    }

    setLoading(true);
    try {
      await userAPI.requestAdmin();
      toast.success('Solicitud enviada. El propietario será notificado.');
      window.location.reload(); // Recargar para actualizar el rol
    } catch (error) {
      const message = error.response?.data?.message || 'Error al enviar solicitud';
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  if (user?.rol === 'solicita') {
    return (
      <Card>
        <div className="text-center py-8">
          <Shield className="w-16 h-16 text-yellow-500 mx-auto mb-4" />
          <h3 className="text-lg font-semibold text-gray-900 mb-2">
            Solicitud Pendiente
          </h3>
          <p className="text-gray-600">
            Ya has solicitado permisos de administrador.
            El propietario revisará tu solicitud pronto.
          </p>
          <Badge variant="warning" className="mt-4">
            Esperando aprobación
          </Badge>
        </div>
      </Card>
    );
  }

  if (['administrador', 'propietario'].includes(user?.rol)) {
    return (
      <Card>
        <div className="text-center py-8">
          <Shield className="w-16 h-16 text-green-500 mx-auto mb-4" />
          <h3 className="text-lg font-semibold text-gray-900 mb-2">
            Ya eres Administrador
          </h3>
          <p className="text-gray-600">
            Tienes permisos administrativos en el sistema.
          </p>
          <Badge variant="success" className="mt-4">
            {user.rol}
          </Badge>
        </div>
      </Card>
    );
  }

  return (
    <Card>
      <div className="flex items-start gap-4">
        <div className="flex-shrink-0 w-12 h-12 bg-purple-100 rounded-full flex items-center justify-center">
          <Shield className="w-6 h-6 text-purple-600" />
        </div>
        <div className="flex-1">
          <h3 className="text-lg font-semibold text-gray-900">
            Solicitar permisos de administrador
          </h3>
          <p className="text-sm text-gray-600 mt-1">
            Si necesitas gestionar usuarios o acceder al panel de administración,
            puedes solicitar permisos al propietario del sistema.
          </p>
          <ul className="text-sm text-gray-600 mt-3 space-y-1 list-disc list-inside">
            <li>Gestión de usuarios</li>
            <li>Acceso al historial de actividad</li>
            <li>Estadísticas del sistema</li>
          </ul>
          <Button
            onClick={handleRequestAdmin}
            loading={loading}
            className="mt-4"
          >
            Enviar solicitud
          </Button>
        </div>
      </div>
    </Card>
  );
};

export const SettingsPage = () => {
  const { user, updateUser, logout } = useAuth();
  const location = useLocation();
  const [activeTab, setActiveTab] = useState(location.state?.tab || 'profile');
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);

  const tabs = [
    { id: 'profile', name: 'Perfil', icon: User },
    { id: 'security', name: 'Seguridad', icon: Shield },
    { id: 'ai', name: 'IA', icon: Sparkles },
    { id: 'appearance', name: 'Apariencia', icon: Palette },
    ...(user?.rol === 'usuario' || user?.rol === 'solicita' ? [{ id: 'role', name: 'Rol', icon: Shield }] : []),
    ...(user?.rol !== 'propietario' ? [{ id: 'danger', name: 'Zona de Peligro', icon: Trash2 }] : []),
  ];

  return (
    <div className="space-y-6 fade-in">
      <div>
        <h1 className="text-3xl font-bold text-gray-900">Configuración</h1>
        <p className="text-gray-600 mt-1">
          Administra tu cuenta y preferencias
        </p>
      </div>

      {/* Tabs */}
      <div className="border-b border-gray-200">
        <nav className="flex gap-8 overflow-x-auto">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 py-4 px-1 border-b-2 font-medium text-sm whitespace-nowrap transition-colors ${activeTab === tab.id
                ? 'border-primary-500 text-primary-600'
                : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                }`}
            >
              <tab.icon size={20} />
              {tab.name}
            </button>
          ))}
        </nav>
      </div>

      {/* Tab Content */}
      {activeTab === 'profile' && <ProfileTab user={user} updateUser={updateUser} />}
      {activeTab === 'security' && <SecurityTab user={user} updateUser={updateUser} />}
      {activeTab === 'ai' && <AITab />}
      {activeTab === 'appearance' && <AppearanceTab />}
      {activeTab === 'role' && <RoleRequestTab user={user} />}
      {activeTab === 'danger' && (
        <DangerZoneTab
          onDeleteAccount={() => setIsDeleteDialogOpen(true)}
        />
      )}

      {/* Delete Account Dialog */}
      <DeleteAccountDialog
        isOpen={isDeleteDialogOpen}
        onClose={() => setIsDeleteDialogOpen(false)}
        onConfirm={() => {
          localStorage.removeItem('token');
          localStorage.removeItem('user');
          window.location.href = '/';
        }}
      />
    </div>
  );
};

// Profile Tab
const ProfileTab = ({ user, updateUser }) => {
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    nombre_usuario: user?.nombre_usuario || '',
    correo_electronico: user?.correo_electronico || '',
    contrasena_actual: '',
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);

    try {
      await userAPI.updateProfile(formData);
      await updateUser();
      toast.success('Perfil actualizado');
      setFormData({ ...formData, contrasena_actual: '' });
    } catch (error) {
      const message = error.response?.data?.message || 'Error al actualizar';
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  const handlePhotoUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const formData = new FormData();
    formData.append('foto', file);

    try {
      await userAPI.uploadProfilePhoto(formData);
      await updateUser();
      toast.success('Foto actualizada');
    } catch (error) {
      const message = error.response?.data?.message || 'Error al subir foto';
      toast.error(message);
    }
  };

  return (
    <div className="space-y-6">
      <Card>
        <h2 className="text-xl font-semibold text-gray-900 mb-4">
          Información Personal
        </h2>

        {/* Profile Photo */}
        <div className="flex items-center gap-6 mb-6 pb-6 border-b border-gray-200">
          <div className="relative">
            {user?.foto_perfil ? (
              <img
                src={`/uploads/profiles/${user.foto_perfil}`}
                alt="Perfil"
                className="w-20 h-20 rounded-full object-cover"
              />
            ) : (
              <div className="w-20 h-20 rounded-full bg-primary-100 flex items-center justify-center">
                <User className="w-10 h-10 text-primary-600" />
              </div>
            )}
            <label
              htmlFor="photo-upload"
              className="absolute bottom-0 right-0 p-1.5 bg-surface rounded-full border-2 border-surface shadow-lg cursor-pointer hover:bg-gray-50"
            >
              <Camera size={16} className="text-gray-600" />
            </label>
            <input
              type="file"
              id="photo-upload"
              className="hidden"
              accept="image/*"
              onChange={handlePhotoUpload}
            />
          </div>
          <div>
            <h3 className="font-medium text-gray-900">{user?.nombre_usuario}</h3>
            <p className="text-sm text-gray-600">{user?.correo_electronico}</p>
            <Badge variant="primary" className="mt-2">
              {user?.rol}
            </Badge>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            label="Nombre de usuario"
            type="text"
            value={formData.nombre_usuario}
            onChange={(e) =>
              setFormData({ ...formData, nombre_usuario: e.target.value })
            }
            maxLength="50"
            required
          />

          <Input
            label="Correo electrónico"
            type="email"
            value={formData.correo_electronico}
            onChange={(e) =>
              setFormData({ ...formData, correo_electronico: e.target.value })
            }
            maxLength="200"
            required
          />

          <Input
            label="Contraseña actual *"
            type="password"
            value={formData.contrasena_actual}
            onChange={(e) =>
              setFormData({ ...formData, contrasena_actual: e.target.value })
            }
            placeholder="Confirma tu contraseña"
            required
          />
          <p className="text-xs text-gray-500 -mt-2">
            Requerida para cambiar el email o nombre de usuario
          </p>

          <Button type="submit" loading={loading}>
            Guardar cambios
          </Button>
        </form>
      </Card>
    </div>
  );
};

// Security Tab
const SecurityTab = ({ user, updateUser }) => {
  const [loading, setLoading] = useState(false);
  const [passwordForm, setPasswordForm] = useState({
    contrasena_actual: '',
    contrasena_nueva: '',
    confirmar_contrasena: '',
  });

  const handlePasswordChange = async (e) => {
    e.preventDefault();

    if (passwordForm.contrasena_nueva !== passwordForm.confirmar_contrasena) {
      toast.error('Las contraseñas no coinciden');
      return;
    }

    setLoading(true);

    try {
      await userAPI.changePassword({
        contrasena_actual: passwordForm.contrasena_actual,
        contrasena_nueva: passwordForm.contrasena_nueva,
      });
      setPasswordForm({
        contrasena_actual: '',
        contrasena_nueva: '',
        confirmar_contrasena: '',
      });
      toast.success('Contraseña actualizada');
    } catch (error) {
      const message = error.response?.data?.message || 'Error al cambiar contraseña';
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  // Activar/desactivar 2FA pide la contraseña (el backend la exige)
  const [is2FAModalOpen, setIs2FAModalOpen] = useState(false);
  const [contrasena2FA, setContrasena2FA] = useState('');
  const [loading2FA, setLoading2FA] = useState(false);

  const close2FAModal = () => {
    setIs2FAModalOpen(false);
    setContrasena2FA('');
  };

  const handle2FAToggle = async (e) => {
    e.preventDefault();
    setLoading2FA(true);
    try {
      await userAPI.toggle2FA({
        enable: !user.autenticacion_2fa,
        contrasena: contrasena2FA,
      });
      await updateUser();
      toast.success(
        user.autenticacion_2fa
          ? '2FA desactivado'
          : '2FA activado'
      );
      close2FAModal();
    } catch (error) {
      const message = error.response?.data?.message || 'Error al cambiar 2FA';
      toast.error(message);
    } finally {
      setLoading2FA(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* 2FA */}
      <Card>
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-semibold text-gray-900">
              Verificación en 2 pasos
            </h3>
            <p className="text-sm text-gray-600 mt-1">
              Añade una capa extra de seguridad a tu cuenta
            </p>
            <Badge
              variant={user?.autenticacion_2fa ? 'success' : 'warning'}
              className="mt-2"
            >
              {user?.autenticacion_2fa ? 'Activado' : 'Desactivado'}
            </Badge>
          </div>
          <Button
            variant={user?.autenticacion_2fa ? 'danger' : 'primary'}
            onClick={() => setIs2FAModalOpen(true)}
          >
            {user?.autenticacion_2fa ? 'Desactivar' : 'Activar'}
          </Button>
        </div>
      </Card>

      <Modal
        isOpen={is2FAModalOpen}
        onClose={close2FAModal}
        title={user?.autenticacion_2fa ? 'Desactivar verificación en 2 pasos' : 'Activar verificación en 2 pasos'}
        size="sm"
      >
        <form onSubmit={handle2FAToggle} className="space-y-4">
          <p className="text-sm text-gray-600">
            {user?.autenticacion_2fa
              ? 'Al desactivarla, para entrar solo hará falta tu contraseña.'
              : 'Al iniciar sesión recibirás un código en tu correo electrónico.'}
          </p>
          <Input
            label="Contraseña actual"
            type="password"
            value={contrasena2FA}
            onChange={(e) => setContrasena2FA(e.target.value)}
            placeholder="Confirma tu contraseña"
            autoFocus
            required
          />
          <div className="flex gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={close2FAModal} className="flex-1">
              Cancelar
            </Button>
            <Button
              type="submit"
              variant={user?.autenticacion_2fa ? 'danger' : 'primary'}
              loading={loading2FA}
              className="flex-1"
            >
              {user?.autenticacion_2fa ? 'Desactivar' : 'Activar'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Change Password */}
      <Card>
        <h2 className="text-xl font-semibold text-gray-900 mb-4">
          Cambiar Contraseña
        </h2>
        <form onSubmit={handlePasswordChange} className="space-y-4">
          <Input
            label="Contraseña actual"
            type="password"
            value={passwordForm.contrasena_actual}
            onChange={(e) =>
              setPasswordForm({
                ...passwordForm,
                contrasena_actual: e.target.value,
              })
            }
            required
          />

          <Input
            label="Nueva contraseña"
            type="password"
            value={passwordForm.contrasena_nueva}
            onChange={(e) =>
              setPasswordForm({
                ...passwordForm,
                contrasena_nueva: e.target.value,
              })
            }
            required
          />

          <Input
            label="Confirmar nueva contraseña"
            type="password"
            value={passwordForm.confirmar_contrasena}
            onChange={(e) =>
              setPasswordForm({
                ...passwordForm,
                confirmar_contrasena: e.target.value,
              })
            }
            required
          />

          <Button type="submit" loading={loading}>
            Cambiar contraseña
          </Button>
        </form>
      </Card>
    </div>
  );
};

// Danger Zone Tab
const DangerZoneTab = ({ onDeleteAccount }) => {
  return (
    <Card className="border-2 border-red-200">
      <div className="flex items-start gap-4">
        <div className="flex-shrink-0 w-12 h-12 bg-red-100 rounded-full flex items-center justify-center">
          <Trash2 className="w-6 h-6 text-red-600" />
        </div>
        <div className="flex-1">
          <h3 className="text-lg font-semibold text-red-900">Eliminar cuenta</h3>
          <p className="text-sm text-red-700 mt-1">
            Esta acción es irreversible. Se eliminarán todos tus datos, cuentas y
            movimientos permanentemente.
          </p>
          <Button
            variant="danger"
            onClick={onDeleteAccount}
            className="mt-4"
          >
            Eliminar mi cuenta
          </Button>
        </div>
      </div>
    </Card>
  );
};

// Delete Account Dialog
const DeleteAccountDialog = ({ isOpen, onClose, onConfirm }) => {
  const [password, setPassword] = useState('');
  const [confirm1, setConfirm1] = useState('');
  const [confirm2, setConfirm2] = useState('');
  const [loading, setLoading] = useState(false);

  const handleDelete = async () => {
    if (confirm1 !== 'ELIMINAR' || confirm2 !== 'ELIMINAR') {
      toast.error('Debes escribir ELIMINAR en ambos campos');
      return;
    }

    setLoading(true);

    try {
      await userAPI.deleteAccount({
        contrasena: password,
        confirmacion1: confirm1,
        confirmacion2: confirm2,
      });
      toast.success('Cuenta eliminada');
      onConfirm();
    } catch (error) {
      const message = error.response?.data?.message || 'Error al eliminar cuenta';
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Eliminar cuenta" size="md">
      <div className="space-y-4">
        <div className="bg-red-50 border border-red-200 rounded-lg p-4">
          <p className="text-sm font-medium text-red-900">
            ⚠️ Esta acción es irreversible
          </p>
          <p className="text-sm text-red-800 mt-2">
            Se eliminarán permanentemente:
          </p>
          <ul className="text-sm text-red-800 list-disc list-inside mt-2 space-y-1">
            <li>Tu cuenta de usuario</li>
            <li>Todas tus cuentas bancarias</li>
            <li>Todos tus movimientos</li>
            <li>Archivos adjuntos</li>
          </ul>
        </div>

        <Input
          label="Contraseña"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Tu contraseña actual"
          required
        />

        <Input
          label="Escribe ELIMINAR"
          type="text"
          value={confirm1}
          onChange={(e) => setConfirm1(e.target.value)}
          placeholder="ELIMINAR"
          required
        />

        <Input
          label="Escribe ELIMINAR nuevamente"
          type="text"
          value={confirm2}
          onChange={(e) => setConfirm2(e.target.value)}
          placeholder="ELIMINAR"
          required
        />

        <div className="flex gap-3 pt-4 border-t border-gray-200">
          <Button variant="secondary" onClick={onClose} className="flex-1">
            Cancelar
          </Button>
          <Button
            variant="danger"
            onClick={handleDelete}
            loading={loading}
            className="flex-1"
          >
            Eliminar cuenta
          </Button>
        </div>
      </div>
    </Modal>
  );
};