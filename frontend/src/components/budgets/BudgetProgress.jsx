import { formatMoney } from '../../utils/formatters';

// Color según cuánto se ha gastado: verde hasta el 75 %, amarillo hasta el
// 100 % y rojo al pasarse. El 75 % coincide con UMBRAL_AVISO de BudgetHint.jsx
// (aviso en el formulario de movimientos)
export const budgetLevel = (porcentaje) => {
  if (porcentaje > 100) return { bar: 'bg-red-500', text: 'text-red-600', label: 'Superado' };
  if (porcentaje >= 75) return { bar: 'bg-yellow-500', text: 'text-yellow-600', label: 'Cerca del límite' };
  return { bar: 'bg-green-500', text: 'text-green-600', label: 'Bien' };
};

// Una fila: categoría, "210 € de 300 €", barra y lo que queda. Si se pasa
// progresoMes (mes en curso), una línea en la barra marca cuánto mes ha pasado.
export const BudgetProgress = ({ item, progresoMes = null, compact = false }) => {
  const level = budgetLevel(item.porcentaje);
  const width = Math.min(item.porcentaje, 100);
  const showPace = progresoMes !== null && progresoMes > 0 && progresoMes < 100;

  return (
    <div>
      <div className="flex items-center justify-between gap-3 text-sm">
        <span className="min-w-0 truncate text-gray-900 font-medium">
          {item.categoria}
          {item.motivo && <span className="font-normal text-gray-600"> · {item.motivo}</span>}
          {item.es_excepcion && (
            <span className="ml-2 text-xs font-normal text-purple-600">solo este mes</span>
          )}
        </span>
        <span className="flex-shrink-0 text-gray-700">
          <span className="font-semibold text-gray-900">{formatMoney(item.gastado, item.moneda)}</span>
          {' de '}
          {formatMoney(item.importe, item.moneda)}
        </span>
      </div>

      <div className="relative mt-1">
        <div
          className="h-2.5 bg-gray-100 rounded-full overflow-hidden"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(width)}
          aria-label={`${item.categoria}: ${item.porcentaje} % del presupuesto`}
        >
          <div className={`h-full rounded-full ${level.bar}`} style={{ width: `${width}%` }} />
        </div>
        {/* Punto del mes en que estamos: sobresale de la barra para que no
            parezca un hueco. blue-600 es fijo, se ve igual en los dos temas */}
        {showPace && (
          <div
            className="absolute -top-1 -bottom-1 w-1 -ml-0.5 rounded-full bg-blue-600"
            style={{ left: `${progresoMes}%` }}
            title={`Hoy: ha pasado el ${progresoMes} % del mes`}
          />
        )}
      </div>

      <div className="flex items-center justify-between gap-3 mt-1 text-xs">
        <span className={level.text}>
          {item.restante >= 0
            ? `Quedan ${formatMoney(item.restante, item.moneda)}`
            : `Te has pasado ${formatMoney(-item.restante, item.moneda)}`}
        </span>
        <span className="text-gray-500">
          {item.porcentaje} %
          {!compact && ` · ${item.num_movimientos} mov.`}
        </span>
      </div>
    </div>
  );
};
