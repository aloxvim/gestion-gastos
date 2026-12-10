import { useState, useEffect } from 'react';
import { budgetsAPI, categoriesAPI } from '../services/api';
import { Card } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { Modal } from '../components/common/Modal';
import { Input } from '../components/common/Input';
import { Select } from '../components/common/Select';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { EmptyState } from '../components/common/EmptyState';
import { BudgetProgress } from '../components/budgets/BudgetProgress';
import { Target, ChevronLeft, ChevronRight, Plus, Pencil, Trash2, Repeat, CalendarDays } from 'lucide-react';
import { formatMoney, capitalizeFirst } from '../utils/formatters';
import { getBudgetPaceMarker } from '../utils/preferences';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';

const shiftMonth = (mes, n) => {
  const [y, m] = mes.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

const currentMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

const EMPTY_FORM = { id_categoria: '', importe: '', moneda: '', repetir: 'siempre', mes: '', motivo: '' };
const MAX_MOTIVO = 50;

// Crear (todos los campos) o editar (solo el importe)
const BudgetModal = ({ isOpen, onClose, onSaved, editing, categories, monedas, mesActual }) => {
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  // Solo al abrir: si dependiera de monedas/mesActual, cualquier render del
  // padre borraría lo que se está escribiendo
  useEffect(() => {
    if (!isOpen) return;
    setForm(editing
      ? { ...EMPTY_FORM, importe: String(editing.importe), motivo: editing.motivo || '' }
      : { ...EMPTY_FORM, moneda: monedas[0] || 'EUR', mes: mesActual });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, editing]);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const response = editing
        ? await budgetsAPI.update(editing.id, {
          importe: form.importe,
          ...(editing.mes ? { motivo: form.motivo } : {}),
        })
        : await budgetsAPI.create({
          id_categoria: Number(form.id_categoria),
          importe: form.importe,
          moneda: form.moneda,
          mes: form.repetir === 'mes' ? form.mes : null,
          motivo: form.repetir === 'mes' ? form.motivo : null,
        });
      toast.success(response.data.message);
      onSaved();
      onClose();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Error al guardar');
    } finally {
      setSaving(false);
    }
  };

  // Solo en los presupuestos de un mes concreto
  const motivoInput = (
    <Input
      label="Motivo (opcional)"
      value={form.motivo}
      onChange={set('motivo')}
      maxLength={MAX_MOTIVO}
      placeholder="Por ejemplo: Navidad, Campaña de verano…"
    />
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={editing ? `Presupuesto de ${editing.categoria}` : 'Nuevo presupuesto'}
      size="sm"
    >
      <form onSubmit={submit} className="space-y-4">
        {editing ? (
          <>
            <p className="text-sm text-gray-600">
              {editing.mes
                ? `Solo para ${editing.mes_nombre}.`
                : 'Para todos los meses. El importe nuevo vale desde este mes; los meses anteriores conservan el que tenían.'}
              {' '}Para cambiar la categoría o los meses, bórralo y crea otro.
            </p>
            {editing.mes && motivoInput}
          </>
        ) : (
          <>
            <Select
              label="Categoría"
              value={form.id_categoria}
              onChange={set('id_categoria')}
              required
              options={[
                { value: '', label: 'Elige una categoría' },
                ...categories.map((c) => ({ value: c.id, label: c.nombre })),
              ]}
            />

            <fieldset>
              <legend className="block text-sm font-medium text-gray-700 mb-1">¿Para qué meses?</legend>
              <div className="space-y-2">
                <label className="flex items-start gap-2 text-sm text-gray-700">
                  <input
                    type="radio"
                    name="repetir"
                    value="siempre"
                    checked={form.repetir === 'siempre'}
                    onChange={set('repetir')}
                    className="mt-0.5"
                  />
                  <span>Todos los meses <span className="text-gray-500">(lo normal)</span></span>
                </label>
                <label className="flex items-start gap-2 text-sm text-gray-700">
                  <input
                    type="radio"
                    name="repetir"
                    value="mes"
                    checked={form.repetir === 'mes'}
                    onChange={set('repetir')}
                    className="mt-0.5"
                  />
                  <span>
                    Solo un mes concreto
                    <span className="block text-gray-500">Si también tienes uno para todos los meses, ese mes se usa este en su lugar</span>
                  </span>
                </label>
              </div>
              {form.repetir === 'mes' && (
                <input
                  type="month"
                  className="input mt-2"
                  value={form.mes}
                  onChange={set('mes')}
                  required
                  aria-label="Mes"
                />
              )}
            </fieldset>

            {form.repetir === 'mes' && motivoInput}

            {monedas.length > 1 && (
              <Select
                label="Moneda"
                value={form.moneda}
                onChange={set('moneda')}
                options={monedas.map((m) => ({ value: m, label: m }))}
              />
            )}
          </>
        )}

        <Input
          label="Gasto máximo al mes"
          type="number"
          inputMode="decimal"
          min="0.01"
          step="0.01"
          value={form.importe}
          onChange={set('importe')}
          required
          autoFocus={Boolean(editing)}
        />

        <div className="flex gap-3 pt-2">
          <Button type="button" variant="secondary" className="flex-1" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" className="flex-1" loading={saving}>
            Guardar
          </Button>
        </div>
      </form>
    </Modal>
  );
};

// Lista de presupuestos (fijos o excepciones) con editar y borrar
const BudgetList = ({ title, icon: Icon, items, empty, onEdit, onDelete }) => (
  <Card>
    <h3 className="text-lg font-semibold text-gray-900 mb-3 flex items-center gap-2">
      <Icon size={20} className="text-gray-500" />
      {title}
    </h3>
    {items.length === 0 ? (
      <p className="text-sm text-gray-500">{empty}</p>
    ) : (
      <ul className="divide-y divide-gray-100">
        {items.map((p) => (
          <li key={p.id} className="flex items-center justify-between gap-3 py-2 text-sm">
            <span className="min-w-0">
              <span className="block truncate text-gray-900 font-medium">{p.categoria}</span>
              {p.mes_nombre && (
                <span className="block text-xs text-gray-500">
                  <span>{capitalizeFirst(p.mes_nombre)}</span>
                  {p.motivo && <> · {p.motivo}</>}
                </span>
              )}
              {!p.mes && p.desde_nombre && (
                <span className="block text-xs text-gray-500">Desde {p.desde_nombre}</span>
              )}
            </span>
            <span className="flex items-center gap-1 flex-shrink-0">
              <span className="font-semibold text-gray-900 mr-2">{formatMoney(p.importe, p.moneda)}</span>
              <button
                type="button"
                onClick={() => onEdit(p)}
                className="p-1.5 rounded-lg text-gray-500 hover:text-primary-600 hover:bg-gray-100"
                aria-label={`Cambiar el importe de ${p.categoria}`}
              >
                <Pencil size={16} />
              </button>
              <button
                type="button"
                onClick={() => onDelete(p)}
                className="p-1.5 rounded-lg text-gray-500 hover:text-red-600 hover:bg-gray-100"
                aria-label={`Eliminar el presupuesto de ${p.categoria}`}
              >
                <Trash2 size={16} />
              </button>
            </span>
          </li>
        ))}
      </ul>
    )}
  </Card>
);

export const BudgetsPage = () => {
  const [mes, setMes] = useState(currentMonth);
  const [data, setData] = useState(null);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [showPace] = useState(getBudgetPaceMarker);

  useEffect(() => {
    categoriesAPI.getAll()
      .then((res) => setCategories(res.data.data.categorias))
      .catch(() => toast.error('Error al cargar las categorías'));
  }, []);

  useEffect(() => {
    load(mes);
  }, [mes]);

  const load = async (m) => {
    setLoading(true);
    try {
      const response = await budgetsAPI.get(m);
      setData(response.data.data);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Error al cargar los presupuestos');
    } finally {
      setLoading(false);
    }
  };

  const openCreate = () => {
    setEditing(null);
    setModalOpen(true);
  };

  const openEdit = (p) => {
    setEditing(p);
    setModalOpen(true);
  };

  const confirmDelete = async () => {
    try {
      const response = await budgetsAPI.delete(deleting.id);
      toast.success(response.data.message);
      load(mes);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Error al eliminar');
    }
  };

  const presupuestos = data?.presupuestos || [];
  const fijos = presupuestos.filter((p) => !p.mes);
  const excepciones = presupuestos.filter((p) => p.mes);
  const isCurrent = mes === currentMonth();

  return (
    <div className="space-y-6 fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Presupuestos</h1>
          <p className="text-gray-600 mt-1">Cuánto quieres gastar como mucho al mes en cada categoría</p>
        </div>
        <Button onClick={openCreate}>
          <Plus size={20} />
          Nuevo presupuesto
        </Button>
      </div>

      {loading && !data ? (
        <div className="flex justify-center items-center h-64">
          <LoadingSpinner size="lg" />
        </div>
      ) : presupuestos.length === 0 ? (
        <EmptyState
          icon={Target}
          title="Aún no tienes presupuestos"
          description="Pon un límite de gasto al mes a una categoría (por ejemplo, 300 € en Alimentación) y verás cuánto llevas gastado mientras el mes avanza. Solo cuentan los gastos con esa categoría."
          action={
            <div className="flex justify-center">
              <Button onClick={openCreate}>
                <Plus size={20} />
                Crear el primero
              </Button>
            </div>
          }
        />
      ) : (
        <>
          {/* Cómo va el mes */}
          <Card>
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
              <h2 className="text-xl font-semibold text-gray-900">
                <span>{capitalizeFirst(data.mes_nombre)}</span>
                {isCurrent && <span className="ml-2 text-sm font-normal text-gray-500">(mes en curso)</span>}
              </h2>
              <div className="flex items-center gap-2">
                <Button variant="secondary" onClick={() => setMes(shiftMonth(mes, -1))} aria-label="Mes anterior">
                  <ChevronLeft size={20} />
                </Button>
                <input
                  type="month"
                  className="input w-56"
                  value={mes}
                  onChange={(e) => e.target.value && setMes(e.target.value)}
                  aria-label="Mes"
                />
                <Button variant="secondary" onClick={() => setMes(shiftMonth(mes, 1))} aria-label="Mes siguiente">
                  <ChevronRight size={20} />
                </Button>
              </div>
            </div>

            {loading ? (
              <div className="flex justify-center py-8"><LoadingSpinner /></div>
            ) : data.estado.length === 0 ? (
              <p className="text-sm text-gray-500">Ningún presupuesto se aplica a este mes.</p>
            ) : (
              <>
                {isCurrent && showPace && (
                  <p className="text-xs text-gray-500 mb-4">
                    <span className="inline-block w-1 h-3 rounded-full bg-blue-600 align-middle mr-1" aria-hidden="true" />
                    La marca azul es el día de hoy: ha pasado el {data.progreso_mes} % del mes. Si la barra de color
                    la sobrepasa, estás gastando más rápido de lo que da el presupuesto para el mes entero.
                  </p>
                )}
                <ul className="space-y-5">
                  {data.estado.map((item) => (
                    <li key={item.id}>
                      <BudgetProgress item={item} progresoMes={isCurrent && showPace ? data.progreso_mes : null} />
                    </li>
                  ))}
                </ul>
                {isCurrent && !showPace && (
                  <p className="text-xs text-gray-500 mt-5">
                    ¿Quieres ver en cada barra en qué punto del mes estás, para saber si vas demasiado rápido?
                    Actívalo en <Link to="/settings" state={{ tab: 'appearance' }} className="text-primary-600 hover:text-primary-700">Configuración → Apariencia</Link>.
                  </p>
                )}
              </>
            )}
          </Card>

          {/* Gestión */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <BudgetList
              title="Todos los meses"
              icon={Repeat}
              items={fijos}
              empty="No tienes presupuestos para todos los meses."
              onEdit={openEdit}
              onDelete={setDeleting}
            />
            <BudgetList
              title="Solo un mes concreto"
              icon={CalendarDays}
              items={excepciones}
              empty="Ninguno. Úsalos para un mes con un gasto distinto al habitual (por ejemplo, una campaña)."
              onEdit={openEdit}
              onDelete={setDeleting}
            />
          </div>
        </>
      )}

      <BudgetModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onSaved={() => load(mes)}
        editing={editing}
        categories={categories}
        monedas={data?.monedas || ['EUR']}
        mesActual={mes}
      />

      <ConfirmDialog
        isOpen={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={confirmDelete}
        title="Eliminar presupuesto"
        message={deleting
          ? (deleting.mes
            ? `¿Eliminar el presupuesto de «${deleting.categoria}» de ${deleting.mes_nombre}? Tus movimientos no cambian.`
            : `¿Eliminar el presupuesto de «${deleting.categoria}»? Desaparece de todos los meses, también de los pasados. Tus movimientos no cambian.`)
          : ''}
        confirmText="Eliminar"
      />
    </div>
  );
};
