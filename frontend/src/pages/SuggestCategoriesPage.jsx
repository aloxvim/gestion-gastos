import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { analysisAPI, categoriesAPI } from '../services/api';
import { Card } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { Input } from '../components/common/Input';
import { EmptyState } from '../components/common/EmptyState';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { Badge } from '../components/common/Badge';
import { Sparkles, Key, AlertTriangle, CheckCircle2, TrendingUp, TrendingDown } from 'lucide-react';
import { formatMoney } from '../utils/formatters';
import toast from 'react-hot-toast';

// Fecha local en formato YYYY-MM-DD (toISOString usaría UTC y podría cambiar de día)
const toDateString = (date) => {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

const PERIODOS = [
  { id: 'todo', name: 'Todos' },
  { id: 'anio', name: 'Este año' },
  { id: 'tres_meses', name: 'Últimos 3 meses' },
  { id: 'personalizado', name: 'Personalizado' },
];

const getRango = (periodo) => {
  const hoy = new Date();
  switch (periodo) {
    case 'anio':
      return { fecha_desde: toDateString(new Date(hoy.getFullYear(), 0, 1)) };
    case 'tres_meses':
      return { fecha_desde: toDateString(new Date(hoy.getFullYear(), hoy.getMonth() - 2, 1)) };
    default:
      return {};
  }
};

const formatTotales = (totales) =>
  Object.entries(totales || {}).map(([moneda, cantidad]) => formatMoney(cantidad, moneda)).join(' + ');

export const SuggestCategoriesPage = () => {
  const [config, setConfig] = useState(null);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [periodo, setPeriodo] = useState('todo');
  const [rangoPersonalizado, setRangoPersonalizado] = useState({ fecha_desde: '', fecha_hasta: '' });
  const [buscando, setBuscando] = useState(false);
  const [aplicando, setAplicando] = useState(false);
  const [resultado, setResultado] = useState(null);
  // Por cada grupo: categoría elegida ('' = no cambiar) y si está marcado
  const [eleccion, setEleccion] = useState([]);

  useEffect(() => {
    const load = async () => {
      try {
        const [configRes, catRes] = await Promise.all([analysisAPI.getConfig(), categoriesAPI.getAll()]);
        setConfig(configRes.data.data.config);
        setCategories(catRes.data.data.categorias);
      } catch (error) {
        toast.error(error.response?.data?.message || 'Error al cargar la configuración');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const handleSuggest = async () => {
    const rango = periodo === 'personalizado'
      ? Object.fromEntries(Object.entries(rangoPersonalizado).filter(([, v]) => v))
      : getRango(periodo);

    if (rango.fecha_desde && rango.fecha_hasta && rango.fecha_desde > rango.fecha_hasta) {
      toast.error('La fecha de inicio es posterior a la de fin');
      return;
    }

    setBuscando(true);
    try {
      const response = await analysisAPI.suggest(rango);
      const sugerencias = response.data.data.sugerencias;
      setResultado(sugerencias);
      setEleccion(sugerencias.grupos.map((g) => ({
        id_categoria: g.sugerencia ? String(g.sugerencia.id) : '',
        marcado: !!g.sugerencia,
      })));
    } catch (error) {
      toast.error(error.response?.data?.message || 'Error al pedir las sugerencias');
    } finally {
      setBuscando(false);
    }
  };

  const marcados = resultado
    ? resultado.grupos.filter((_, i) => eleccion[i]?.marcado && eleccion[i]?.id_categoria)
    : [];
  const movimientosMarcados = marcados.reduce((n, g) => n + g.movimiento_ids.length, 0);

  const handleApply = async () => {
    // Una asignación por categoría, con todos sus movimientos
    const porCategoria = {};
    resultado.grupos.forEach((g, i) => {
      const e = eleccion[i];
      if (e?.marcado && e.id_categoria) {
        (porCategoria[e.id_categoria] ??= []).push(...g.movimiento_ids);
      }
    });

    setAplicando(true);
    try {
      const response = await analysisAPI.apply({
        asignaciones: Object.entries(porCategoria).map(([id, ids]) => ({ id_categoria: Number(id), movimiento_ids: ids })),
      });
      toast.success(response.data.message);
      setConfig((prev) => ({ ...prev, sin_categoria: response.data.data.sin_categoria }));
      // Quitar de la lista lo que ya se ha guardado
      const quedan = resultado.grupos
        .map((g, i) => ({ g, e: eleccion[i] }))
        .filter(({ e }) => !(e?.marcado && e.id_categoria));
      setResultado({ ...resultado, grupos: quedan.map(({ g }) => g) });
      setEleccion(quedan.map(({ e }) => e));
    } catch (error) {
      toast.error(error.response?.data?.message || 'Error al guardar las categorías');
    } finally {
      setAplicando(false);
    }
  };

  const setGrupo = (i, cambios) =>
    setEleccion((prev) => prev.map((e, k) => (k === i ? { ...e, ...cambios } : e)));

  const marcarTodos = (valor) =>
    setEleccion((prev) => prev.map((e) => ({ ...e, marcado: valor && !!e.id_categoria })));

  if (loading) {
    return (
      <div className="flex justify-center items-center h-64">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  return (
    <div className="space-y-6 fade-in">
      <div>
        <h1 className="text-3xl font-bold text-gray-900">Sugerir categorías</h1>
        <p className="text-gray-600 mt-1">
          La IA lee las anotaciones de tus movimientos sin categoría y te propone una.
          Tú revisas la lista y decides qué se guarda.
        </p>
      </div>

      {!config?.clave_configurada ? (
        <Card>
          <EmptyState
            icon={Key}
            title="Configura tu clave de Google AI Studio"
            description="Las sugerencias usan Google Gemini. Guarda tu clave API gratuita en Configuración para empezar."
            action={
              <Link to="/settings" state={{ tab: 'ai' }}>
                <Button className="mx-auto">Ir a Configuración</Button>
              </Link>
            }
          />
        </Card>
      ) : config.sin_categoria === 0 && !resultado ? (
        <Card>
          <EmptyState
            icon={CheckCircle2}
            title="Todos tus movimientos tienen categoría"
            description="No hay ningún ingreso ni gasto sin categoría. Los «Mover dinero» no llevan."
          />
        </Card>
      ) : (
        <>
          <Card>
            <p className="text-sm text-gray-700 mb-4">
              Tienes <strong>{config.sin_categoria}</strong> {config.sin_categoria === 1 ? 'movimiento' : 'movimientos'} sin
              categoría. ¿De qué periodo quieres sugerencias?
            </p>
            <div className="flex flex-wrap gap-2 mb-4">
              {PERIODOS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPeriodo(p.id)}
                  className={`px-3 py-1.5 rounded-lg text-sm border transition-colors ${periodo === p.id
                    ? 'border-primary-500 bg-primary-50 text-primary-700'
                    : 'border-gray-200 text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  {p.name}
                </button>
              ))}
            </div>

            {periodo === 'personalizado' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
                <Input
                  label="Desde"
                  type="date"
                  value={rangoPersonalizado.fecha_desde}
                  onChange={(e) => setRangoPersonalizado({ ...rangoPersonalizado, fecha_desde: e.target.value })}
                />
                <Input
                  label="Hasta"
                  type="date"
                  value={rangoPersonalizado.fecha_hasta}
                  onChange={(e) => setRangoPersonalizado({ ...rangoPersonalizado, fecha_hasta: e.target.value })}
                />
              </div>
            )}

            <Button onClick={handleSuggest} loading={buscando}>
              <Sparkles size={18} />
              {buscando ? 'Pidiendo sugerencias…' : 'Pedir sugerencias'}
            </Button>
            {buscando && (
              <p className="text-sm text-gray-500 mt-2">Puede tardar hasta un minuto.</p>
            )}

            <div className="flex items-start gap-2 mt-4 p-3 rounded-lg bg-yellow-50 border border-yellow-200 text-sm text-yellow-800">
              <AlertTriangle size={18} className="flex-shrink-0 mt-0.5" />
              <p>
                Solo se envían a Google las anotaciones (sin importes, fechas ni cuentas) y los
                nombres de las categorías. La API gratuita de Gemini tiene límites de uso: si falla,
                vuelve a intentarlo en unos minutos o elige un periodo más corto.
              </p>
            </div>
          </Card>

          {resultado && (
            <Card>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
                <div>
                  <h2 className="text-xl font-semibold text-gray-900">Sugerencias</h2>
                  <p className="text-sm text-gray-500">
                    Cada fila agrupa los movimientos con la misma anotación.
                    {resultado.sin_nota > 0 && ` ${resultado.sin_nota} sin anotación no se pueden sugerir.`}
                    {resultado.grupos_pendientes > 0 &&
                      ` Hay ${resultado.grupos_pendientes} anotaciones más: aplica estas y vuelve a pedir sugerencias.`}
                  </p>
                </div>
                {resultado.grupos.length > 0 && (
                  <div className="flex gap-3 text-sm flex-shrink-0">
                    <button type="button" onClick={() => marcarTodos(true)} className="text-primary-600 hover:underline">
                      Marcar todas
                    </button>
                    <button type="button" onClick={() => marcarTodos(false)} className="text-primary-600 hover:underline">
                      Desmarcar todas
                    </button>
                  </div>
                )}
              </div>

              {resultado.grupos.length === 0 ? (
                <p className="text-sm text-gray-500 py-4 text-center">No queda nada por categorizar en este periodo.</p>
              ) : (
                <>
                  <ul className="divide-y divide-gray-100 border border-gray-200 rounded-lg">
                    {resultado.grupos.map((g, i) => {
                      const e = eleccion[i] || {};
                      return (
                        <li key={`${g.tipo}|${g.nota}`} className="flex flex-col md:flex-row md:items-center gap-3 p-3">
                          <label className="flex items-start gap-3 flex-1 min-w-0 cursor-pointer">
                            <input
                              type="checkbox"
                              className="mt-1 h-4 w-4"
                              checked={!!e.marcado}
                              disabled={!e.id_categoria}
                              onChange={(ev) => setGrupo(i, { marcado: ev.target.checked })}
                              aria-label={`Aplicar a «${g.nota}»`}
                            />
                            <span className="min-w-0">
                              <span className="block text-gray-900 break-words">{g.nota}</span>
                              <span className="flex flex-wrap items-center gap-2 text-xs text-gray-500 mt-0.5">
                                {g.tipo === 'ingreso' ? (
                                  <Badge variant="success"><TrendingUp size={12} className="mr-1" />Ingreso</Badge>
                                ) : (
                                  <Badge variant="danger"><TrendingDown size={12} className="mr-1" />Gasto</Badge>
                                )}
                                {g.veces} {g.veces === 1 ? 'movimiento' : 'movimientos'} · {formatTotales(g.totales)}
                                {!g.sugerencia && <span className="italic">· la IA no encontró ninguna</span>}
                              </span>
                            </span>
                          </label>
                          <select
                            className="input md:w-56"
                            value={e.id_categoria || ''}
                            onChange={(ev) => setGrupo(i, { id_categoria: ev.target.value, marcado: !!ev.target.value })}
                            aria-label={`Categoría para «${g.nota}»`}
                          >
                            <option value="">— Sin categoría —</option>
                            {categories.map((c) => (
                              <option key={c.id} value={c.id}>{c.nombre}</option>
                            ))}
                          </select>
                        </li>
                      );
                    })}
                  </ul>

                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mt-4">
                    <p className="text-sm text-gray-600">
                      {movimientosMarcados > 0
                        ? `Se guardará la categoría en ${movimientosMarcados} ${movimientosMarcados === 1 ? 'movimiento' : 'movimientos'}.`
                        : 'Marca las filas que quieras guardar.'}
                    </p>
                    <Button onClick={handleApply} loading={aplicando} disabled={movimientosMarcados === 0}>
                      <CheckCircle2 size={18} />
                      Guardar categorías
                    </Button>
                  </div>
                </>
              )}
            </Card>
          )}
        </>
      )}
    </div>
  );
};
