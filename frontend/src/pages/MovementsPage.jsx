import { useState, useEffect, useRef } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { movementsAPI, accountsAPI, categoriesAPI, openAttachment } from '../services/api';
import { Card } from '../components/common/Card';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { Button } from '../components/common/Button';
import { Modal } from '../components/common/Modal';
import { Input } from '../components/common/Input';
import { Select } from '../components/common/Select';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { EmptyState } from '../components/common/EmptyState';
import { Badge } from '../components/common/Badge';
import { MovementModal, ImportModal } from '../components/movements/MovementModals';

import {
  Plus,
  TrendingUp,
  TrendingDown,
  Filter,
  Download,
  Upload,
  X,
  Paperclip,
  Eye,
  Edit,
  Trash2,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Search,
  ArrowLeftRight,
  ArrowRight,
  Tag,
  Sparkles,
} from 'lucide-react';
import { formatMoney, formatDate, formatDateShort, getTransferAccounts } from '../utils/formatters';
import toast from 'react-hot-toast';

export const MovementsPage = () => {
  const [searchParams] = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [movements, setMovements] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [createType, setCreateType] = useState('ingreso');
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [selectedMovement, setSelectedMovement] = useState(null);
  const [showFilters, setShowFilters] = useState(false);
  const [filters, setFilters] = useState({
    id_cuenta: '',
    tipo: '',
    id_categoria: '',
    fecha_desde: '',
    fecha_hasta: '',
    busqueda: '',
    order_by: '',
    order_dir: 'DESC',
  });
  // Texto del buscador; se pasa a filters.busqueda cuando se deja de escribir
  const [searchInput, setSearchInput] = useState('');
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 20,
    total: 0,
  });
  const isInitialLoadRef = useRef(true);
  // Evita descargar dos veces al llegar con ?action=export (StrictMode ejecuta los efectos dos veces)
  const exportLaunchedRef = useRef(false);

  // Abre el modal de creación con el tipo preseleccionado ('ingreso' o 'retirada')
  const openCreateModal = (type = 'ingreso') => {
    setCreateType(type);
    setIsCreateModalOpen(true);
  };

  useEffect(() => {
    loadData();
    const action = searchParams.get('action');
    const type = searchParams.get('type');
    if (action === 'create') {
      openCreateModal(['retirada', 'transferencia'].includes(type) ? type : 'ingreso');
    } else if (action === 'export' && !exportLaunchedRef.current) {
      exportLaunchedRef.current = true;
      handleExportJSON();
    }
    isInitialLoadRef.current = false;
  }, [searchParams]);

  useEffect(() => {
    if (!isInitialLoadRef.current) {
      loadMovements();
    }
  }, [filters, pagination.page]);

  // Buscar en las anotaciones 350 ms después de la última tecla, volviendo a la página 1
  useEffect(() => {
    const busqueda = searchInput.trim();
    if (busqueda === filters.busqueda) return;

    const timer = setTimeout(() => {
      setFilters((prev) => ({ ...prev, busqueda }));
      setPagination((prev) => ({ ...prev, page: 1 }));
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadData = async () => {
    try {
      const [movementsRes, accountsRes, categoriesRes] = await Promise.all([
        movementsAPI.getAll({
          limit: pagination.limit,
          offset: 0,
        }),
        accountsAPI.getAll(),
        categoriesAPI.getAll(),
      ]);
      setCategories(categoriesRes.data.data.categorias);
      setMovements(movementsRes.data.data.movimientos);
      setPagination((prev) => ({
        ...prev,
        total: movementsRes.data.data.total,
      }));
      setAccounts(accountsRes.data.data.cuentas);
    } catch (error) {
      toast.error('Error al cargar datos');
    } finally {
      setLoading(false);
    }
  };

  const loadMovements = async () => {
    try {
      const cleanFilters = Object.fromEntries(
        Object.entries(filters).filter(([_, v]) => v !== '')
      );
      const response = await movementsAPI.getAll({
        ...cleanFilters,
        limit: pagination.limit,
        offset: (pagination.page - 1) * pagination.limit,
      });
      setMovements(response.data.data.movimientos);
      setPagination((prev) => ({
        ...prev,
        total: response.data.data.total,
      }));
    } catch (error) {
      toast.error('Error al cargar movimientos');
    }
  };

  const handleDelete = async () => {
    try {
      await movementsAPI.delete(selectedMovement.id);
      toast.success('Movimiento eliminado');
      loadMovements();
    } catch (error) {
      const message = error.response?.data?.message || 'Error al eliminar';
      toast.error(message);
    }
  };

  const handleExportCSV = async () => {
    try {
      // Filtrar solo los parámetros relevantes para la exportación (sin paginación)
      const exportFilters = {
        id_cuenta: filters.id_cuenta,
        tipo: filters.tipo,
        id_categoria: filters.id_categoria,
        fecha_desde: filters.fecha_desde,
        fecha_hasta: filters.fecha_hasta,
      };

      // Remover campos vacíos
      Object.keys(exportFilters).forEach(key => {
        if (!exportFilters[key]) delete exportFilters[key];
      });

      const response = await movementsAPI.exportCSV(exportFilters);
      const blob = new Blob([response.data], { type: 'text/csv' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `movimientos_${new Date().toISOString().split('T')[0]}.csv`;
      a.click();
      toast.success('Exportado a CSV');
    } catch (error) {
      toast.error('Error al exportar');
    }
  };

  const handleExportJSON = async () => {
    try {
      // Filtrar solo los parámetros relevantes para la exportación (sin paginación)
      const exportFilters = {
        id_cuenta: filters.id_cuenta,
        tipo: filters.tipo,
        id_categoria: filters.id_categoria,
        fecha_desde: filters.fecha_desde,
        fecha_hasta: filters.fecha_hasta,
      };

      // Remover campos vacíos
      Object.keys(exportFilters).forEach(key => {
        if (!exportFilters[key]) delete exportFilters[key];
      });

      const response = await movementsAPI.exportJSON(exportFilters);
      const blob = new Blob([response.data], {
        type: 'application/json',
      });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `movimientos_${new Date().toISOString().split('T')[0]}.json`;
      a.click();
      toast.success('Exportado a JSON');
    } catch (error) {
      toast.error('Error al exportar');
    }
  };

  const resetFilters = () => {
    setFilters({
      id_cuenta: '',
      tipo: '',
      id_categoria: '',
      fecha_desde: '',
      fecha_hasta: '',
      busqueda: '',
      order_by: '',
      order_dir: 'DESC',
    });
    setSearchInput('');
    setPagination((prev) => ({ ...prev, page: 1 }));
  };

  const hasActiveFilters = Boolean(
    filters.id_cuenta || filters.tipo || filters.id_categoria || filters.fecha_desde || filters.fecha_hasta || filters.busqueda
  );

  const totalPages = Math.ceil(pagination.total / pagination.limit);

  if (loading) {
    return (
      <div className="flex justify-center items-center h-64">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  return (
    <div className="space-y-6 fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Movimientos</h1>
          <p className="text-gray-600 mt-1">
            Historial completo de ingresos y gastos
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" onClick={() => setShowFilters(!showFilters)}>
            <Filter size={20} />
            Filtros
          </Button>
          <Button variant="secondary" onClick={handleExportJSON}>
            <Download size={20} />
            Exportar JSON
          </Button>
          <Link to="/suggest-categories">
            <Button variant="secondary">
              <Sparkles size={20} />
              Sugerir categorías
            </Button>
          </Link>
          <Button variant="secondary" onClick={() => setIsImportModalOpen(true)}>
            <Upload size={20} />
            Importar
          </Button>
          {accounts.length >= 2 && (
            <Button variant="secondary" onClick={() => openCreateModal('transferencia')}>
              <ArrowLeftRight size={20} />
              Mover dinero
            </Button>
          )}
          <Button onClick={() => openCreateModal()}>
            <Plus size={20} />
            Nuevo
          </Button>
        </div>
      </div>

      {/* Filters */}
      {showFilters && (
        <Card>
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-medium text-gray-900">Filtros</h3>
            <button
              onClick={() => setShowFilters(false)}
              className="text-gray-400 hover:text-gray-600"
            >
              <X size={20} />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <Select
              label="Cuenta"
              value={filters.id_cuenta}
              onChange={(e) =>
                setFilters({ ...filters, id_cuenta: e.target.value })
              }
              options={[
                { value: '', label: 'Todas las cuentas' },
                ...accounts.map((acc) => ({ value: acc.id, label: acc.nombre })),
              ]}
            />
            <Select
              label="Tipo"
              value={filters.tipo}
              onChange={(e) => setFilters({ ...filters, tipo: e.target.value })}
              options={[
                { value: '', label: 'Todos' },
                { value: 'ingreso', label: 'Ingresos' },
                { value: 'retirada', label: 'Gastos' },
                { value: 'transferencia', label: 'Mover dinero' },
              ]}
            />
            <Select
              label="Categoría"
              value={filters.id_categoria}
              onChange={(e) => {
                setFilters({ ...filters, id_categoria: e.target.value });
                setPagination((prev) => ({ ...prev, page: 1 }));
              }}
              options={[
                { value: '', label: 'Todas' },
                { value: 'sin', label: 'Sin categoría' },
                ...categories.map((cat) => ({ value: cat.id, label: cat.nombre })),
              ]}
            />
            <Input
              label="Desde"
              type="date"
              value={filters.fecha_desde}
              onChange={(e) =>
                setFilters({ ...filters, fecha_desde: e.target.value })
              }
            />
            <Input
              label="Hasta"
              type="date"
              value={filters.fecha_hasta}
              onChange={(e) =>
                setFilters({ ...filters, fecha_hasta: e.target.value })
              }
            />
            <Select
              label="Ordenar por"
              value={filters.order_by}
              onChange={(e) =>
                setFilters({ ...filters, order_by: e.target.value })
              }
              options={[
                { value: 'fecha_movimiento', label: 'Fecha' },
                { value: 'cantidad', label: 'Cantidad' },
              ]}
            />
            <Select
              label="Dirección"
              value={filters.order_dir}
              onChange={(e) =>
                setFilters({ ...filters, order_dir: e.target.value })
              }
              options={[
                { value: 'DESC', label: 'Descendente' },
                { value: 'ASC', label: 'Ascendente' },
              ]}
            />
            <div className="lg:col-span-2 flex items-end">
              <Button
                variant="secondary"
                onClick={resetFilters}
                className="w-full"
              >
                Limpiar filtros
              </Button>
            </div>
          </div>
        </Card>
      )}

      {/* Buscador por anotaciones */}
      <div className="relative">
        <Search
          size={20}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
        />
        <input
          type="text"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Buscar en las anotaciones…"
          aria-label="Buscar en las anotaciones"
          maxLength={1000}
          className="input pl-10 pr-10"
        />
        {searchInput && (
          <button
            type="button"
            onClick={() => setSearchInput('')}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
            aria-label="Borrar búsqueda"
          >
            <X size={18} />
          </button>
        )}
      </div>

      {/* Movements Table */}
      {movements.length === 0 && hasActiveFilters ? (
        <EmptyState
          icon={Search}
          title="Sin resultados"
          description={
            filters.busqueda
              ? `Ningún movimiento contiene "${filters.busqueda}" en sus anotaciones con los filtros actuales`
              : 'Ningún movimiento coincide con los filtros actuales'
          }
          action={
            <Button variant="secondary" onClick={resetFilters}>
              Limpiar búsqueda y filtros
            </Button>
          }
        />
      ) : movements.length === 0 ? (
        <EmptyState
          icon={TrendingUp}
          title="No hay movimientos"
          description="Registra tu primer ingreso o gasto para comenzar"
          action={
            <Button onClick={() => openCreateModal()}>
              <Plus size={20} />
              Crear movimiento
            </Button>
          }
        />
      ) : (
        <>
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-50 border-b border-gray-200">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Fecha
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Tipo
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Categoría
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Cuenta
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Cantidad
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Notas
                    </th>
                    <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Acciones
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-surface divide-y divide-gray-200">
                  {movements.map((movement) => (
                    <tr key={movement.id} className="hover:bg-gray-50">
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600">
                        <div className="flex items-center gap-2">
                          <Calendar size={16} />
                          {formatDate(movement.fecha_movimiento)}
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        {movement.id_transferencia ? (
                          <Badge variant="primary">
                            <ArrowLeftRight size={14} className="mr-1" />
                            Mover dinero
                          </Badge>
                        ) : movement.tipo === 'ingreso' ? (
                          <Badge variant="success">
                            <TrendingUp size={14} className="mr-1" />
                            Ingreso
                          </Badge>
                        ) : (
                          <Badge variant="danger">
                            <TrendingDown size={14} className="mr-1" />
                            Gasto
                          </Badge>
                        )}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm">
                        {movement.categoria_nombre ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gray-100 text-gray-700">
                            <Tag size={12} />
                            {movement.categoria_nombre}
                          </span>
                        ) : (
                          <span className="text-gray-400">-</span>
                        )}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        {movement.id_transferencia ? (
                          (() => {
                            const { from, to } = getTransferAccounts(movement);
                            return (
                              <div className="flex items-center gap-2 text-sm font-medium text-gray-900">
                                <div className="w-3 h-3 rounded-full" style={{ backgroundColor: from.color }}></div>
                                <span>{from.nombre}</span>
                                <ArrowRight size={14} className="text-gray-400" />
                                <div className="w-3 h-3 rounded-full" style={{ backgroundColor: to.color }}></div>
                                <span>{to.nombre}</span>
                              </div>
                            );
                          })()
                        ) : (
                          <div className="flex items-center gap-2">
                            <div
                              className="w-3 h-3 rounded-full"
                              style={{ backgroundColor: movement.cuenta_color }}
                            ></div>
                            <span className="text-sm font-medium text-gray-900">
                              {movement.cuenta_nombre}
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        {movement.id_transferencia ? (
                          <span className="text-sm font-semibold text-gray-700">
                            {formatMoney(movement.cantidad)}
                          </span>
                        ) : (
                          <span
                            className={`text-sm font-semibold ${movement.tipo === 'ingreso'
                              ? 'text-green-600'
                              : 'text-red-600'
                              }`}
                          >
                            {movement.tipo === 'ingreso' ? '+' : '-'}
                            {formatMoney(movement.cantidad)}
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-600">
                        <div className="max-w-xs truncate" title={movement.notas || ''}>
                          {movement.notas || '-'}
                        </div>
                        {/* En un "mover dinero" el adjunto está en la salida (contraparte_adjunto desde la entrada) */}
                        {(movement.adjunto || movement.contraparte_adjunto) && (
                          <button
                            type="button"
                            onClick={() =>
                              openAttachment(movement.id).catch(() =>
                                toast.error('No se pudo abrir el archivo adjunto')
                              )
                            }
                            className="flex items-center gap-1 text-primary-600 hover:text-primary-800 mt-1 cursor-pointer"
                          >
                            <Paperclip size={14} />
                            <span className="text-xs underline">Ver archivo adjunto</span>
                          </button>
                        )}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            onClick={() => {
                              setSelectedMovement(movement);
                              setIsEditModalOpen(true);
                            }}
                            className="text-primary-600 hover:text-primary-900"
                          >
                            <Edit size={18} />
                          </button>
                          <button
                            onClick={() => {
                              setSelectedMovement(movement);
                              setIsDeleteDialogOpen(true);
                            }}
                            className="text-red-600 hover:text-red-900"
                          >
                            <Trash2 size={18} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between">
              <p className="text-sm text-gray-600">
                Mostrando {(pagination.page - 1) * pagination.limit + 1} -{' '}
                {Math.min(pagination.page * pagination.limit, pagination.total)} de{' '}
                {pagination.total} movimientos
              </p>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  onClick={() =>
                    setPagination((prev) => ({ ...prev, page: prev.page - 1 }))
                  }
                  disabled={pagination.page === 1}
                >
                  <ChevronLeft size={20} />
                </Button>
                <span className="text-sm text-gray-600">
                  Página {pagination.page} de {totalPages}
                </span>
                <Button
                  variant="secondary"
                  onClick={() =>
                    setPagination((prev) => ({ ...prev, page: prev.page + 1 }))
                  }
                  disabled={pagination.page === totalPages}
                >
                  <ChevronRight size={20} />
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Modals */}
      <MovementModal
        isOpen={isCreateModalOpen}
        defaultType={createType}
        onClose={() => setIsCreateModalOpen(false)}
        onSuccess={() => {
          setIsCreateModalOpen(false);
          loadMovements();
        }}
        accounts={accounts}
        categories={categories}
      />

      <MovementModal
        isOpen={isEditModalOpen}
        onClose={() => {
          setIsEditModalOpen(false);
          setSelectedMovement(null);
        }}
        onSuccess={() => {
          setIsEditModalOpen(false);
          setSelectedMovement(null);
          loadMovements();
        }}
        accounts={accounts}
        categories={categories}
        movement={selectedMovement}
      />

      <ImportModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        onSuccess={() => {
          setIsImportModalOpen(false);
          loadMovements();
        }}
      />

      <ConfirmDialog
        isOpen={isDeleteDialogOpen}
        onClose={() => {
          setIsDeleteDialogOpen(false);
          setSelectedMovement(null);
        }}
        onConfirm={handleDelete}
        title="Eliminar movimiento"
        message={selectedMovement?.id_transferencia
          ? '¿Estás seguro de eliminar este movimiento de dinero? Se eliminará tanto la salida como la entrada y se actualizará el balance de las dos cuentas.'
          : '¿Estás seguro de eliminar este movimiento? Se actualizará el balance de la cuenta.'}
        confirmText="Eliminar"
        variant="danger"
      />
    </div>
  );
};