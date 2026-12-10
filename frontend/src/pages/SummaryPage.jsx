import { useState, useEffect } from 'react';
import { summaryAPI } from '../services/api';
import { Card } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { EmptyState } from '../components/common/EmptyState';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  TrendingUp,
  TrendingDown,
  PiggyBank,
  Mail,
  Send,
} from 'lucide-react';
import { formatMoney, capitalizeFirst } from '../utils/formatters';
import toast from 'react-hot-toast';

// Mes en formato AAAA-MM desplazado n meses (n negativo = hacia atrás)
const shiftMonth = (mes, n) => {
  const [y, m] = mes.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

const currentMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

// Los totales vienen por moneda ({ EUR: 120.5 }); casi siempre habrá solo una
const formatTotales = (totales) => {
  const entries = Object.entries(totales || {});
  if (entries.length === 0) return formatMoney(0);
  return entries.map(([moneda, cantidad]) => formatMoney(cantidad, moneda)).join(' + ');
};

const sum = (totales) => Object.values(totales || {}).reduce((a, b) => a + b, 0);

// "+12 % respecto a octubre" (o nada si el mes anterior fue 0)
const Comparison = ({ actual, anterior, mesAnterior, inverse = false }) => {
  const a = sum(actual);
  const b = sum(anterior);
  if (b === 0) {
    return <p className="text-xs text-gray-500 mt-1">Sin datos de {mesAnterior} para comparar</p>;
  }
  const pct = Math.round(((a - b) * 100) / Math.abs(b));
  // En gastos, subir es malo; en ingresos y ahorro, bueno
  const good = inverse ? pct < 0 : pct > 0;
  const color = pct === 0 ? 'text-gray-500' : good ? 'text-green-600' : 'text-red-600';
  return (
    <p className={`text-xs mt-1 ${color}`}>
      {pct > 0 ? '+' : ''}{pct} % respecto a {mesAnterior} ({formatTotales(anterior)})
    </p>
  );
};

const StatCard = ({ title, icon: Icon, iconClass, valueClass, totales, children }) => (
  <Card>
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-sm text-gray-600">{title}</p>
        <p className={`text-2xl font-bold mt-1 ${valueClass}`}>{formatTotales(totales)}</p>
        {children}
      </div>
      <div className={`w-12 h-12 rounded-lg flex items-center justify-center flex-shrink-0 ${iconClass}`}>
        <Icon className="w-6 h-6" />
      </div>
    </div>
  </Card>
);

// Lista de categorías con barras (la mayor ocupa toda la barra)
const CategoryBreakdown = ({ titulo, categorias, vacio, barClass }) => {
  const max = categorias[0] ? sum(categorias[0].totales) : 0;

  return (
    <Card>
      <h3 className="text-lg font-semibold text-gray-900 mb-4">{titulo}</h3>
      {categorias.length === 0 ? (
        <p className="text-sm text-gray-500">{vacio}</p>
      ) : (
        <ul className="space-y-3">
          {categorias.map((cat) => (
            <li key={cat.id ?? 'sin'}>
              <div className="flex items-center justify-between gap-3 text-sm">
                <span className={`truncate ${cat.id === null ? 'text-gray-500 italic' : 'text-gray-900 font-medium'}`}>
                  {cat.nombre}
                  <span className="ml-2 text-xs text-gray-500 not-italic font-normal">
                    {cat.num_movimientos} mov.
                  </span>
                </span>
                <span className="flex-shrink-0 text-gray-900">
                  {formatTotales(cat.totales)}
                  <span className="ml-2 text-xs text-gray-500">{cat.porcentaje} %</span>
                </span>
              </div>
              <div className="mt-1 h-2 bg-gray-100 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full ${cat.id === null ? 'bg-gray-400' : barClass}`}
                  style={{ width: `${max > 0 ? (sum(cat.totales) / max) * 100 : 0}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
};

export const SummaryPage = () => {
  const [mes, setMes] = useState(() => shiftMonth(currentMonth(), -1));
  const [resumen, setResumen] = useState(null);
  const [loading, setLoading] = useState(true);
  const [savingEmail, setSavingEmail] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);

  useEffect(() => {
    loadSummary(mes);
  }, [mes]);

  const loadSummary = async (m) => {
    setLoading(true);
    try {
      const response = await summaryAPI.get(m);
      setResumen(response.data.data.resumen);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Error al cargar el resumen');
    } finally {
      setLoading(false);
    }
  };

  const toggleEmail = async () => {
    setSavingEmail(true);
    try {
      const response = await summaryAPI.setEmail(!resumen.correo_activo);
      setResumen((prev) => ({ ...prev, correo_activo: response.data.data.correo_activo }));
      toast.success(response.data.message);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Error al guardar');
    } finally {
      setSavingEmail(false);
    }
  };

  const sendTest = async () => {
    setSendingTest(true);
    try {
      const response = await summaryAPI.sendTest(mes);
      toast.success(response.data.message);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Error al enviar');
    } finally {
      setSendingTest(false);
    }
  };

  const isCurrentOrFuture = mes >= currentMonth();

  return (
    <div className="space-y-6 fade-in">
      {/* Cabecera y selector de mes */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Resumen mensual</h1>
          <p className="text-gray-600 mt-1">Cómo te ha ido el mes: ingresos, gastos y cuentas</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={() => setMes(shiftMonth(mes, -1))} aria-label="Mes anterior">
            <ChevronLeft size={20} />
          </Button>
          <input
            type="month"
            className="input w-56"
            value={mes}
            max={currentMonth()}
            onChange={(e) => e.target.value && setMes(e.target.value)}
            aria-label="Mes"
          />
          <Button
            variant="secondary"
            onClick={() => setMes(shiftMonth(mes, 1))}
            disabled={isCurrentOrFuture}
            aria-label="Mes siguiente"
          >
            <ChevronRight size={20} />
          </Button>
        </div>
      </div>

      {loading || !resumen ? (
        <div className="flex justify-center items-center h-64">
          <LoadingSpinner size="lg" />
        </div>
      ) : (
        <>
          <h2 className="text-xl font-semibold text-gray-900">
            {capitalizeFirst(resumen.mes_nombre)}
            {isCurrentOrFuture && (
              <span className="ml-2 text-sm font-normal text-gray-500">(mes en curso)</span>
            )}
          </h2>

          {resumen.num_movimientos === 0 && resumen.cuentas.length === 0 ? (
            <EmptyState
              icon={CalendarDays}
              title="Sin datos"
              description={`No hay movimientos ni cuentas en ${resumen.mes_nombre}`}
            />
          ) : (
            <>
              {/* Totales */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <StatCard
                  title="Ingresos"
                  icon={TrendingUp}
                  iconClass="bg-green-100 text-green-600"
                  valueClass="text-green-600"
                  totales={resumen.actual.ingresos}
                >
                  <Comparison
                    actual={resumen.actual.ingresos}
                    anterior={resumen.anterior.ingresos}
                    mesAnterior={resumen.mes_anterior_nombre}
                  />
                </StatCard>
                <StatCard
                  title="Gastos"
                  icon={TrendingDown}
                  iconClass="bg-red-100 text-red-600"
                  valueClass="text-red-600"
                  totales={resumen.actual.gastos}
                >
                  <Comparison
                    actual={resumen.actual.gastos}
                    anterior={resumen.anterior.gastos}
                    mesAnterior={resumen.mes_anterior_nombre}
                    inverse
                  />
                </StatCard>
                <StatCard
                  title="Ahorro (ingresos − gastos)"
                  icon={PiggyBank}
                  iconClass="bg-blue-100 text-blue-600"
                  valueClass={sum(resumen.actual.neto) < 0 ? 'text-red-600' : 'text-gray-900'}
                  totales={resumen.actual.neto}
                >
                  <Comparison
                    actual={resumen.actual.neto}
                    anterior={resumen.anterior.neto}
                    mesAnterior={resumen.mes_anterior_nombre}
                  />
                </StatCard>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <CategoryBreakdown
                  titulo="Ingresos por categoría"
                  categorias={resumen.ingresos_por_categoria}
                  vacio="No hubo ingresos este mes"
                  barClass="bg-green-500"
                />
                <CategoryBreakdown
                  titulo="Gastos por categoría"
                  categorias={resumen.gastos_por_categoria}
                  vacio="No hubo gastos este mes"
                  barClass="bg-red-500"
                />

                {/* Cuentas */}
                <Card className="lg:col-span-2">
                  <h3 className="text-lg font-semibold text-gray-900 mb-1">Saldo de las cuentas</h3>
                  <p className="text-xs text-gray-500 mb-4">
                    Al acabar el mes, y cuánto cambió durante el mes (incluye «Mover dinero»)
                  </p>
                  {resumen.cuentas.length === 0 ? (
                    <p className="text-sm text-gray-500">No tenías cuentas en este mes</p>
                  ) : (
                    <ul className="divide-y divide-gray-100">
                      {resumen.cuentas.map((c) => (
                        <li key={c.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                          <span className="flex items-center gap-2 min-w-0">
                            <span className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: c.color }} />
                            <span className="truncate text-gray-900 font-medium">{c.nombre}</span>
                          </span>
                          <span className="flex-shrink-0 text-right">
                            <span className="block text-gray-900 font-semibold">{formatMoney(c.saldo_final, c.moneda)}</span>
                            <span className={`block text-xs ${c.variacion > 0 ? 'text-green-600' : c.variacion < 0 ? 'text-red-600' : 'text-gray-500'}`}>
                              {c.variacion > 0 ? '+' : ''}{formatMoney(c.variacion, c.moneda)}
                            </span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
              </div>
            </>
          )}

          {/* Envío por correo */}
          <Card>
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 bg-primary-100 rounded-lg flex items-center justify-center flex-shrink-0">
                  <Mail className="w-5 h-5 text-primary-600" />
                </div>
                <div>
                  <h3 className="font-semibold text-gray-900">Recibir el resumen por correo</h3>
                  <p className="text-sm text-gray-600">
                    El día 1 de cada mes te enviamos el resumen del mes anterior (si tuviste ingresos o gastos).
                    {resumen.correo_activo ? ' Está activado.' : ' Está desactivado.'}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 flex-shrink-0">
                <Button variant="secondary" onClick={sendTest} loading={sendingTest}>
                  <Send size={18} />
                  Enviarme este mes ahora
                </Button>
                <Button
                  variant={resumen.correo_activo ? 'danger' : 'primary'}
                  onClick={toggleEmail}
                  loading={savingEmail}
                >
                  {resumen.correo_activo ? 'Desactivar' : 'Activar'}
                </Button>
              </div>
            </div>
          </Card>
        </>
      )}
    </div>
  );
};
