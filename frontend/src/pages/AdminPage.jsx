import { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { adminAPI, tagsAPI, categoriesAPI } from '../services/api';
import { Card } from '../components/common/Card';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { Button } from '../components/common/Button';
import { Input } from '../components/common/Input';
import { Select } from '../components/common/Select';
import { Modal } from '../components/common/Modal';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { Badge } from '../components/common/Badge';
import {
  Users,
  Shield,
  Tag,
  Activity,
  Edit,
  Trash2,
  Plus,
  Search,
  BarChart3,
  Shapes,
  Merge,
} from 'lucide-react';
import { formatDate } from '../utils/formatters';
import toast from 'react-hot-toast';

export const AdminPage = () => {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState('users');
  const isOwner = user?.rol === 'propietario';

  const tabs = [
    { id: 'users', name: 'Usuarios', icon: Users },
    { id: 'tags', name: 'Etiquetas', icon: Tag, ownerOnly: true },
    { id: 'categories', name: 'Categorías', icon: Shapes, ownerOnly: true },
    { id: 'activity', name: 'Historial', icon: Activity, ownerOnly: true },
    { id: 'stats', name: 'Estadísticas', icon: BarChart3, ownerOnly: true },
  ];

  const filteredTabs = tabs.filter((tab) => !tab.ownerOnly || isOwner);

  return (
    <div className="space-y-6 fade-in">
      <div className="flex items-center gap-3">
        <div className="w-12 h-12 bg-gradient-to-br from-purple-600 to-pink-600 rounded-xl flex items-center justify-center">
          <Shield className="w-6 h-6 text-white" />
        </div>
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Panel de Administración</h1>
          <p className="text-gray-600">Gestión avanzada del sistema</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="border-b border-gray-200">
        <nav className="flex gap-8 overflow-x-auto">
          {filteredTabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 py-4 px-1 border-b-2 font-medium text-sm whitespace-nowrap transition-colors ${activeTab === tab.id
                ? 'border-purple-500 text-purple-600'
                : 'border-transparent text-gray-500 hover:text-gray-700'
                }`}
            >
              <tab.icon size={20} />
              {tab.name}
            </button>
          ))}
        </nav>
      </div>

      {/* Tab Content */}
      {activeTab === 'users' && <UsersTab isOwner={isOwner} currentUser={user} />}
      {activeTab === 'tags' && isOwner && <TagsTab />}
      {activeTab === 'categories' && isOwner && <CategoriesTab />}
      {activeTab === 'activity' && isOwner && <ActivityTab />}
      {activeTab === 'stats' && isOwner && <StatsTab />}
    </div>
  );
};

// ============================================
// Users Tab
// ============================================
const UsersTab = ({ isOwner, currentUser }) => {
  const [loading, setLoading] = useState(true);
  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState('');
  const [filterRole, setFilterRole] = useState('');
  const [selectedUser, setSelectedUser] = useState(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);

  useEffect(() => {
    loadUsers();
  }, [filterRole]);

  const loadUsers = async () => {
    try {
      const params = {};
      if (filterRole) params.rol = filterRole;
      if (search) params.search = search;

      const response = await adminAPI.getUsers(params);
      setUsers(response.data.data.users);
    } catch (error) {
      toast.error('Error al cargar usuarios');
    } finally {
      setLoading(false);
    }
  };

  const handleRoleChange = async (userId, newRole) => {
    try {
      await adminAPI.changeUserRole({ user_id: userId, new_role: newRole });
      toast.success('Rol actualizado');
      loadUsers();
    } catch (error) {
      const message = error.response?.data?.message || 'Error al cambiar rol';
      toast.error(message);
    }
  };

  const handleDelete = async () => {
    try {
      await adminAPI.deleteUser({ user_id: selectedUser.id });
      toast.success('Usuario eliminado');
      loadUsers();
    } catch (error) {
      const message = error.response?.data?.message || 'Error al eliminar';
      toast.error(message);
    }
  };

  const filteredUsers = users.filter((u) =>
    u.nombre_usuario.toLowerCase().includes(search.toLowerCase()) ||
    u.correo_electronico.toLowerCase().includes(search.toLowerCase())
  );

  if (loading) {
    return <LoadingSpinner size="lg" />;
  }

  return (
    <div className="space-y-6">
      {/* Filters */}
      <Card>
        <div className="flex flex-col md:flex-row gap-4">
          <div className="flex-1">
            <Input
              placeholder="Buscar por nombre o correo..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              icon={<Search size={20} />}
            />
          </div>
          <Select
            value={filterRole}
            onChange={(e) => setFilterRole(e.target.value)}
            options={[
              { value: '', label: 'Todos los roles' },
              { value: 'usuario', label: 'Usuario' },
              { value: 'solicita', label: 'Solicita admin' },
              { value: 'administrador', label: 'Administrador' },
              { value: 'propietario', label: 'Propietario' },
            ]}
          />
        </div>
      </Card>

      {/* Users Table */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                  Usuario
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                  Correo
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                  Rol
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                  2FA
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                  Último acceso
                </th>
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">
                  Acciones
                </th>
              </tr>
            </thead>
            <tbody className="bg-surface divide-y divide-gray-200">
              {filteredUsers.map((u) => (
                <tr key={u.id} className="hover:bg-gray-50">
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="flex items-center gap-3">
                      {u.foto_perfil ? (
                        <img
                          src={`/uploads/profiles/${u.foto_perfil}`}
                          alt={u.nombre_usuario}
                          className="w-10 h-10 rounded-full object-cover border-2 border-primary-200"
                          onError={(e) => {
                            e.target.onerror = null;
                            e.target.style.display = 'none';
                            e.target.nextSibling.style.display = 'flex';
                          }}
                        />
                      ) : null}
                      <div
                        className={`w-10 h-10 bg-primary-100 rounded-full flex items-center justify-center ${u.foto_perfil ? 'hidden' : ''}`}
                      >
                        <Users size={20} className="text-primary-600" />
                      </div>
                      <span className="font-medium text-gray-900">
                        {u.nombre_usuario}
                      </span>
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600">
                    {u.correo_electronico}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    {u.rol === 'propietario' || (u.rol === 'administrador' && !isOwner) ? (
                      <Badge variant="primary">{u.rol}</Badge>
                    ) : u.rol === 'solicita' && !isOwner ? (
                      <Badge variant="warning">{u.rol}</Badge>
                    ) : (
                      <Select
                        value={u.rol}
                        onChange={(e) => handleRoleChange(u.id, e.target.value)}
                        options={[
                          { value: 'usuario', label: 'Usuario' },
                          ...(u.rol === 'solicita' && isOwner ? [{ value: 'solicita', label: 'Solicita' }] : []),
                          ...(isOwner ? [{ value: 'administrador', label: 'Admin' }] : []),
                        ]}
                        className="text-sm"
                        disabled={u.id === currentUser?.id}
                      />
                    )}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <Badge variant={u.autenticacion_2fa ? 'success' : 'warning'}>
                      {u.autenticacion_2fa ? 'Sí' : 'No'}
                    </Badge>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600">
                    {u.ultimo_logueo ? formatDate(u.ultimo_logueo) : 'Nunca'}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-right">
                    {/* Un administrador solo gestiona usuarios normales; a los administradores, solo el propietario */}
                    {u.rol !== 'propietario' && u.id !== currentUser?.id && (isOwner || u.rol !== 'administrador') && (
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => {
                            setSelectedUser(u);
                            setIsEditModalOpen(true);
                          }}
                          className="text-primary-600 hover:text-primary-900"
                        >
                          <Edit size={18} />
                        </button>
                        <button
                          onClick={() => {
                            setSelectedUser(u);
                            setIsDeleteDialogOpen(true);
                          }}
                          className="text-red-600 hover:text-red-900"
                        >
                          <Trash2 size={18} />
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Edit Modal */}
      <EditUserModal
        isOpen={isEditModalOpen}
        onClose={() => {
          setIsEditModalOpen(false);
          setSelectedUser(null);
        }}
        user={selectedUser}
        onSuccess={() => {
          setIsEditModalOpen(false);
          setSelectedUser(null);
          loadUsers();
        }}
      />

      {/* Delete Dialog */}
      <ConfirmDialog
        isOpen={isDeleteDialogOpen}
        onClose={() => {
          setIsDeleteDialogOpen(false);
          setSelectedUser(null);
        }}
        onConfirm={handleDelete}
        title="Eliminar usuario"
        message={`¿Eliminar al usuario "${selectedUser?.nombre_usuario}"? Se eliminarán todos sus datos.`}
        confirmText="Eliminar"
        variant="danger"
      />
    </div>
  );
};

// Edit User Modal
const EditUserModal = ({ isOpen, onClose, user, onSuccess }) => {
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    nombre_usuario: '',
    correo_electronico: '',
    autenticacion_2fa: false,
    nueva_contrasena: '',
  });

  useEffect(() => {
    if (user) {
      setFormData({
        nombre_usuario: user.nombre_usuario,
        correo_electronico: user.correo_electronico,
        autenticacion_2fa: user.autenticacion_2fa,
        nueva_contrasena: '',
      });
    }
  }, [user]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);

    try {
      const dataToSend = {
        user_id: user.id,
        nombre_usuario: formData.nombre_usuario,
        correo_electronico: formData.correo_electronico,
        autenticacion_2fa: formData.autenticacion_2fa,
      };

      // Solo enviar contraseña si se proporcionó
      if (formData.nueva_contrasena) {
        dataToSend.nueva_contrasena = formData.nueva_contrasena;
      }

      await adminAPI.updateUser(dataToSend);
      toast.success('Usuario actualizado');
      onSuccess();
    } catch (error) {
      const message = error.response?.data?.message || 'Error al actualizar';
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Editar Usuario">
      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          label="Nombre de usuario"
          value={formData.nombre_usuario}
          onChange={(e) =>
            setFormData({ ...formData, nombre_usuario: e.target.value })
          }
          required
        />
        <Input
          label="Correo electrónico"
          type="email"
          value={formData.correo_electronico}
          onChange={(e) =>
            setFormData({ ...formData, correo_electronico: e.target.value })
          }
          required
        />
        <Input
          label="Nueva contraseña (opcional)"
          type="password"
          value={formData.nueva_contrasena}
          onChange={(e) =>
            setFormData({ ...formData, nueva_contrasena: e.target.value })
          }
          placeholder="Dejar vacío para no cambiar"
        />
        <div className="flex items-center gap-3">
          <input
            type="checkbox"
            id="2fa"
            checked={formData.autenticacion_2fa}
            onChange={(e) =>
              setFormData({ ...formData, autenticacion_2fa: e.target.checked })
            }
            className="w-4 h-4 text-primary-600 rounded"
          />
          <label htmlFor="2fa" className="text-sm text-gray-700">
            Verificación en 2 pasos
          </label>
        </div>
        <div className="flex gap-3 pt-4">
          <Button type="button" variant="secondary" onClick={onClose} className="flex-1">
            Cancelar
          </Button>
          <Button type="submit" loading={loading} className="flex-1">
            Guardar
          </Button>
        </div>
      </form>
    </Modal>
  );
};

// ============================================
// Tags Tab
// ============================================
const TagsTab = () => {
  const [loading, setLoading] = useState(true);
  const [tags, setTags] = useState([]);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [selectedTag, setSelectedTag] = useState(null);

  useEffect(() => {
    loadTags();
  }, []);

  const loadTags = async () => {
    try {
      const response = await tagsAPI.getAll();
      setTags(response.data.data.etiquetas);
    } catch (error) {
      toast.error('Error al cargar etiquetas');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async () => {
    try {
      await adminAPI.deleteTag(selectedTag.id);
      setIsDeleteDialogOpen(false);
      setSelectedTag(null);
      toast.success('Etiqueta eliminada');
      await loadTags();
    } catch (error) {
      console.error('Error al eliminar:', error.response);
      const message = error.response?.data?.message || 'Error al eliminar';
      toast.error(message);
    }
  };

  if (loading) {
    return <LoadingSpinner size="lg" />;
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <p className="text-gray-600">
          Gestiona las etiquetas disponibles para las cuentas
        </p>
        <Button onClick={() => setIsCreateModalOpen(true)}>
          <Plus size={20} />
          Nueva Etiqueta
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {tags.map((tag) => (
          <Card key={tag.id} hover>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-purple-100 rounded-lg flex items-center justify-center">
                  <Tag className="w-5 h-5 text-purple-600" />
                </div>
                <div>
                  <p className="font-medium text-gray-900">{tag.nombre}</p>
                  <p className="text-sm text-gray-600">
                    {tag.cuentas_usando} cuenta(s)
                  </p>
                </div>
              </div>
              <div className="flex gap-2">
                {tag.cuentas_usando > 0 ? (
                  <Badge variant="info">En uso</Badge>
                ) : (
                  <>
                    <button
                      onClick={() => {
                        setSelectedTag(tag);
                        setIsEditModalOpen(true);
                      }}
                      className="p-2 text-primary-600 hover:bg-primary-50 rounded-lg transition-colors"
                    >
                      <Edit size={18} />
                    </button>
                    <button
                      onClick={() => {
                        setSelectedTag(tag);
                        setIsDeleteDialogOpen(true);
                      }}
                      className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                    >
                      <Trash2 size={18} />
                    </button>
                  </>
                )}
              </div>
            </div>
          </Card>
        ))}
      </div>

      <TagModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onSuccess={() => {
          setIsCreateModalOpen(false);
          loadTags();
        }}
      />

      <TagModal
        isOpen={isEditModalOpen}
        onClose={() => {
          setIsEditModalOpen(false);
          setSelectedTag(null);
        }}
        onSuccess={() => {
          setIsEditModalOpen(false);
          setSelectedTag(null);
          loadTags();
        }}
        tag={selectedTag}
      />

      <ConfirmDialog
        isOpen={isDeleteDialogOpen}
        onClose={() => {
          setIsDeleteDialogOpen(false);
          setSelectedTag(null);
        }}
        onConfirm={handleDelete}
        title="Eliminar etiqueta"
        message={`¿Eliminar la etiqueta "${selectedTag?.nombre}"?`}
        confirmText="Eliminar"
        variant="danger"
      />
    </div>
  );
};

const TagModal = ({ isOpen, onClose, onSuccess, tag = null }) => {
  const [loading, setLoading] = useState(false);
  const [nombre, setNombre] = useState('');

  useEffect(() => {
    setNombre(tag?.nombre || '');
  }, [tag]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);

    try {
      if (tag) {
        await adminAPI.updateTag(tag.id, { nombre });
        toast.success('Etiqueta actualizada');
      } else {
        await adminAPI.createTag({ nombre });
        toast.success('Etiqueta creada');
      }
      onSuccess();
    } catch (error) {
      const message = error.response?.data?.message || 'Error al guardar';
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={tag ? 'Editar Etiqueta' : 'Nueva Etiqueta'}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          label="Nombre"
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          maxLength="100"
          required
        />
        <div className="flex gap-3">
          <Button type="button" variant="secondary" onClick={onClose} className="flex-1">
            Cancelar
          </Button>
          <Button type="submit" loading={loading} className="flex-1">
            {tag ? 'Actualizar' : 'Crear'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};

// ============================================
// Categories Tab
// ============================================
const CATEGORY_TYPES = [
  { value: 'retirada', label: 'Gastos' },
  { value: 'ingreso', label: 'Ingresos' },
  { value: 'ambos', label: 'Ingresos y gastos' },
];

const categoryTypeLabel = (tipo) =>
  CATEGORY_TYPES.find((t) => t.value === tipo)?.label || tipo;

const CategoriesTab = () => {
  const [loading, setLoading] = useState(true);
  const [categories, setCategories] = useState([]);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isMergeOpen, setIsMergeOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    loadCategories();
  }, []);

  const loadCategories = async () => {
    try {
      const response = await categoriesAPI.getAll();
      setCategories(response.data.data.categorias);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Error al cargar categorías');
    } finally {
      setLoading(false);
    }
  };

  const closeAll = () => {
    setIsFormOpen(false);
    setIsMergeOpen(false);
    setIsDeleteDialogOpen(false);
    setSelected(null);
  };

  const handleDelete = async () => {
    try {
      await adminAPI.deleteCategory(selected.id);
      toast.success('Categoría eliminada');
      closeAll();
      await loadCategories();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Error al eliminar');
    }
  };

  if (loading) {
    return <LoadingSpinner size="lg" />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3">
        <p className="text-gray-600">
          Categorías para clasificar los ingresos y gastos de todos los usuarios.
          Las que están en uso no se pueden eliminar, pero sí fusionar con otra.
        </p>
        <Button
          onClick={() => {
            setSelected(null);
            setIsFormOpen(true);
          }}
        >
          <Plus size={20} />
          Nueva Categoría
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {categories.map((cat) => {
          const enUso = Number(cat.movimientos_usando) > 0;
          return (
            <Card key={cat.id} hover>
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 bg-purple-100 rounded-lg flex items-center justify-center flex-shrink-0">
                    <Shapes className="w-5 h-5 text-purple-600" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-medium text-gray-900 truncate">{cat.nombre}</p>
                    <p className="text-sm text-gray-600">
                      {categoryTypeLabel(cat.tipo)} · {cat.movimientos_usando} mov.
                    </p>
                  </div>
                </div>
                <div className="flex gap-1 flex-shrink-0">
                  <button
                    onClick={() => {
                      setSelected(cat);
                      setIsFormOpen(true);
                    }}
                    className="p-2 text-primary-600 hover:bg-primary-50 rounded-lg transition-colors"
                    title="Editar"
                  >
                    <Edit size={18} />
                  </button>
                  {categories.length > 1 && (
                    <button
                      onClick={() => {
                        setSelected(cat);
                        setIsMergeOpen(true);
                      }}
                      className="p-2 text-purple-600 hover:bg-purple-50 rounded-lg transition-colors"
                      title="Fusionar con otra"
                    >
                      <Merge size={18} />
                    </button>
                  )}
                  {!enUso && (
                    <button
                      onClick={() => {
                        setSelected(cat);
                        setIsDeleteDialogOpen(true);
                      }}
                      className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                      title="Eliminar"
                    >
                      <Trash2 size={18} />
                    </button>
                  )}
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      <CategoryModal
        isOpen={isFormOpen}
        onClose={closeAll}
        onSuccess={() => {
          closeAll();
          loadCategories();
        }}
        category={selected}
      />

      <MergeCategoryModal
        isOpen={isMergeOpen}
        onClose={closeAll}
        onSuccess={() => {
          closeAll();
          loadCategories();
        }}
        category={selected}
        categories={categories}
      />

      <ConfirmDialog
        isOpen={isDeleteDialogOpen}
        onClose={closeAll}
        onConfirm={handleDelete}
        title="Eliminar categoría"
        message={`¿Eliminar la categoría "${selected?.nombre}"?`}
        confirmText="Eliminar"
        variant="danger"
      />
    </div>
  );
};

const CategoryModal = ({ isOpen, onClose, onSuccess, category = null }) => {
  const [loading, setLoading] = useState(false);
  const [nombre, setNombre] = useState('');
  const [tipo, setTipo] = useState('retirada');

  useEffect(() => {
    if (isOpen) {
      setNombre(category?.nombre || '');
      setTipo(category?.tipo || 'retirada');
    }
  }, [category, isOpen]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);

    try {
      if (category) {
        await adminAPI.updateCategory(category.id, { nombre, tipo });
        toast.success('Categoría actualizada');
      } else {
        await adminAPI.createCategory({ nombre, tipo });
        toast.success('Categoría creada');
      }
      onSuccess();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Error al guardar');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={category ? 'Editar Categoría' : 'Nueva Categoría'}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          label="Nombre"
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          maxLength="50"
          required
        />
        <Select
          label="Se usa en"
          value={tipo}
          onChange={(e) => setTipo(e.target.value)}
          options={CATEGORY_TYPES}
        />
        <div className="flex gap-3">
          <Button type="button" variant="secondary" onClick={onClose} className="flex-1">
            Cancelar
          </Button>
          <Button type="submit" loading={loading} className="flex-1">
            {category ? 'Actualizar' : 'Crear'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};

const MergeCategoryModal = ({ isOpen, onClose, onSuccess, category, categories }) => {
  const [loading, setLoading] = useState(false);
  const [destino, setDestino] = useState('');

  const options = categories
    .filter((cat) => category && cat.id !== category.id)
    .map((cat) => ({ value: cat.id, label: `${cat.nombre} (${categoryTypeLabel(cat.tipo)})` }));

  useEffect(() => {
    if (isOpen) {
      setDestino(options[0]?.value || '');
    }
  }, [isOpen, category]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);

    try {
      const response = await adminAPI.mergeCategory(category.id, { id_destino: destino });
      toast.success(`Fusionadas: ${response.data.data.movidos} movimiento(s) cambiados de categoría`);
      onSuccess();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Error al fusionar');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Fusionar Categoría">
      <form onSubmit={handleSubmit} className="space-y-4">
        <p className="text-sm text-gray-600">
          Los {category?.movimientos_usando ?? 0} movimiento(s) de <strong>{category?.nombre}</strong> pasarán
          a la categoría elegida y <strong>{category?.nombre}</strong> se eliminará. Afecta a todos los usuarios
          y no se puede deshacer.
        </p>
        <Select
          label="Fusionar con"
          value={destino}
          onChange={(e) => setDestino(e.target.value)}
          options={options}
          required
        />
        <div className="flex gap-3">
          <Button type="button" variant="secondary" onClick={onClose} className="flex-1">
            Cancelar
          </Button>
          <Button type="submit" loading={loading} disabled={!destino} className="flex-1">
            Fusionar
          </Button>
        </div>
      </form>
    </Modal>
  );
};

// ============================================
// Activity Tab
// ============================================
const ActivityTab = () => {
  const [loading, setLoading] = useState(true);
  const [logs, setLogs] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 50, total: 0 });

  useEffect(() => {
    loadLogs();
  }, [pagination.page]);

  const loadLogs = async () => {
    try {
      const response = await adminAPI.getActivityLog({
        limit: pagination.limit,
        offset: (pagination.page - 1) * pagination.limit,
      });
      setLogs(response.data.data.logs);
      setPagination((prev) => ({
        ...prev,
        total: response.data.data.total,
      }));
    } catch (error) {
      toast.error('Error al cargar historial');
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return <LoadingSpinner size="lg" />;
  }

  return (
    <div className="space-y-6">
      <Card>
        <div className="space-y-4">
          {logs.map((log) => (
            <div
              key={log.id}
              className="flex items-start gap-4 p-4 border border-gray-200 rounded-lg hover:bg-gray-50"
            >
              <div className="w-10 h-10 bg-purple-100 rounded-full flex items-center justify-center flex-shrink-0">
                <Activity size={20} className="text-purple-600" />
              </div>
              <div className="flex-1">
                <p className="text-sm text-gray-900">
                  <span className="font-medium">{log.nombre_usuario}</span> {log.accion}
                </p>
                <div className="flex items-center gap-4 mt-1 text-xs text-gray-500">
                  <span>{formatDate(log.fecha)}</span>
                  <span>IP: {log.ip}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
};

// ============================================
// Stats Tab
// ============================================
const StatsTab = () => {
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState(null);

  useEffect(() => {
    loadStats();
  }, []);

  const loadStats = async () => {
    try {
      const response = await adminAPI.getStats();
      setStats(response.data.data.stats);
    } catch (error) {
      toast.error('Error al cargar estadísticas');
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return <LoadingSpinner size="lg" />;
  }

  const statCards = [
    { label: 'Total Usuarios', value: stats.total_usuarios, color: 'blue' },
    { label: 'Usuarios Activos (30 días)', value: stats.usuarios_activos, color: 'green' },
    { label: 'Total Cuentas', value: stats.total_cuentas, color: 'purple' },
    { label: 'Total Movimientos', value: stats.total_movimientos, color: 'orange' },
    { label: 'Usuarios con 2FA', value: stats.usuarios_con_2fa, color: 'pink' },
  ];

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
      {statCards.map((stat, index) => (
        <Card key={index}>
          <p className="text-sm text-gray-600 mb-1">{stat.label}</p>
          <p className="text-3xl font-bold text-gray-900">{stat.value}</p>
        </Card>
      ))}
    </div>
  );
};