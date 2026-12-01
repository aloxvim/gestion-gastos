import { useState, useEffect } from 'react';
import { chartsAPI } from '../services/api';
import { Card } from '../components/common/Card';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { EmptyState } from '../components/common/EmptyState';
import { Select } from '../components/common/Select';
import { ColumnChart, LineChart, Legend, DataTable } from '../components/charts/Charts';
import { BarChart3 } from 'lucide-react';
import toast from 'react-hot-toast';

const PERIODS = [
  { value: 6, label: '6 meses' },
  { value: 12, label: '12 meses' },
  { value: 24, label: '24 meses' },
];

// Colores por entidad, en orden fijo (no por posición): ingresos y gastos
// siempre igual, y cada categoría conserva el suyo al cambiar de periodo
const C = (n) => `var(--chart-${n})`;
const COLOR_INGRESOS = C(1);
const COLOR_GASTOS = C(2);
const COLOR_NEG = 'var(--chart-neg)';
const CATEGORY_SLOTS = [C(1), C(2), C(3), C(4), C(5)];
const COLOR_OTRAS = C(6);
const COLOR_SIN = C(7);

const currentMonthKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

const ChartCard = ({ title, subtitle, children }) => (
  <Card>
    <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
    {subtitle && <p className="text-sm text-gray-500 mb-3">{subtitle}</p>}
    {!subtitle && <div className="mb-3" />}
    {children}
  </Card>
);

export const ChartsPage = () => {
  const [meses, setMeses] = useState(12);
  const [data, setData] = useState(null);
  const [moneda, setMoneda] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const response = await chartsAPI.get(meses);
        const graficas = response.data.data.graficas;
        setData(graficas);
        setMoneda((prev) => (graficas.monedas.includes(prev) ? prev : graficas.monedas[0] || null));
      } catch (error) {
        toast.error(error.response?.data?.message || 'Error al cargar las gráficas');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [meses]);

  const currentMonth = currentMonthKey();
  const d = data && moneda ? data.datos[moneda] : null;
  const hasData = d && (d.ingresos.some((v) => v) || d.gastos.some((v) => v) || d.saldo.some((v) => v !== null));

  const categorySeries = d
    ? d.categorias.map((c) => {
      let color = COLOR_OTRAS;
      if (c.tipo === 'sin') color = COLOR_SIN;
      if (c.tipo === 'categoria') color = CATEGORY_SLOTS[c.posicion];
      return { key: c.clave, label: c.nombre, color, values: c.valores };
    })
    : [];

  return (
    <div className="space-y-6 fade-in">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Gráficas</h1>
          <p className="text-gray-600 mt-1">Cómo evolucionan tus ingresos, gastos y saldo mes a mes</p>
        </div>
        {/* Filtros en una sola fila encima de las gráficas */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-lg border border-gray-300 overflow-hidden" role="group" aria-label="Periodo">
            {PERIODS.map((p) => (
              <button
                key={p.value}
                type="button"
                onClick={() => setMeses(p.value)}
                aria-pressed={meses === p.value}
                className={`px-3 py-2 text-sm font-medium transition-colors ${meses === p.value
                  ? 'bg-primary-600 text-white'
                  : 'bg-surface text-gray-700 hover:bg-gray-50'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          {data?.monedas.length > 1 && (
            <Select
              value={moneda || ''}
              onChange={(e) => setMoneda(e.target.value)}
              options={data.monedas.map((m) => ({ value: m, label: m }))}
              aria-label="Moneda"
            />
          )}
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center items-center h-64">
          <LoadingSpinner size="lg" />
        </div>
      ) : !hasData ? (
        <EmptyState
          icon={BarChart3}
          title="Todavía no hay datos"
          description="Cuando registres movimientos, aquí verás cómo evolucionan mes a mes"
        />
      ) : (
        <>
          {data.monedas.length > 1 && (
            <p className="text-sm text-gray-500 -mt-3">
              Tienes cuentas en varias monedas: se muestran solo las cuentas en {moneda}.
            </p>
          )}

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <ChartCard title="Ingresos y gastos" subtitle="Sin contar «Mover dinero» entre tus cuentas">
              <Legend items={[
                { key: 'i', label: 'Ingresos', color: COLOR_INGRESOS },
                { key: 'g', label: 'Gastos', color: COLOR_GASTOS },
              ]} />
              <ColumnChart
                months={data.meses}
                currentMonth={currentMonth}
                currency={moneda}
                label="Ingresos y gastos por mes"
                series={[
                  { key: 'ingresos', label: 'Ingresos', color: COLOR_INGRESOS, values: d.ingresos },
                  { key: 'gastos', label: 'Gastos', color: COLOR_GASTOS, values: d.gastos },
                ]}
              />
              <DataTable
                months={data.meses}
                currentMonth={currentMonth}
                currency={moneda}
                columns={[
                  { key: 'i', label: 'Ingresos', values: d.ingresos },
                  { key: 'g', label: 'Gastos', values: d.gastos },
                ]}
              />
            </ChartCard>

            <ChartCard title="Ahorro mensual" subtitle="Ingresos menos gastos de cada mes">
              <Legend items={[
                { key: 'p', label: 'Ahorraste', color: COLOR_INGRESOS },
                { key: 'n', label: 'Gastaste más de lo que ingresaste', color: COLOR_NEG },
              ]} />
              <ColumnChart
                months={data.meses}
                currentMonth={currentMonth}
                currency={moneda}
                label="Ahorro mensual"
                colorFor={(v) => (v < 0 ? COLOR_NEG : COLOR_INGRESOS)}
                series={[{ key: 'ahorro', label: 'Ahorro', values: d.ahorro }]}
              />
              <DataTable
                months={data.meses}
                currentMonth={currentMonth}
                currency={moneda}
                columns={[{ key: 'a', label: 'Ahorro', values: d.ahorro }]}
              />
            </ChartCard>

            <ChartCard title="Saldo total" subtitle="Suma de tus cuentas a final de cada mes">
              <LineChart
                months={data.meses}
                currentMonth={currentMonth}
                currency={moneda}
                label="Evolución del saldo total"
                seriesLabel="Saldo total"
                emptyLabel="Aún no tenías cuentas"
                color={COLOR_INGRESOS}
                values={d.saldo}
              />
              <DataTable
                months={data.meses}
                currentMonth={currentMonth}
                currency={moneda}
                columns={[{ key: 's', label: 'Saldo total', values: d.saldo }]}
              />
            </ChartCard>

            <ChartCard
              title="Gastos por categoría"
              subtitle="Tus 5 categorías con más gasto de siempre; el resto, en «Otras»"
            >
              {categorySeries.length === 0 ? (
                <p className="text-sm text-gray-500">No hay gastos en este periodo</p>
              ) : (
                <>
                  <Legend items={categorySeries.map((s) => ({ key: s.key, label: s.label, color: s.color }))} />
                  <ColumnChart
                    months={data.meses}
                    currentMonth={currentMonth}
                    currency={moneda}
                    label="Gastos por categoría y mes"
                    mode="stacked"
                    totalLabel="Total gastos"
                    series={categorySeries}
                  />
                  <DataTable
                    months={data.meses}
                    currentMonth={currentMonth}
                    currency={moneda}
                    columns={categorySeries.map((s) => ({ key: s.key, label: s.label, values: s.values }))}
                  />
                </>
              )}
            </ChartCard>
          </div>
        </>
      )}
    </div>
  );
};
