// Gráficas en SVG propio (sin librerías): columnas agrupadas, apiladas o con
// signo, y línea. Siguen unas reglas fijas: marcas finas (columnas de 24 px como
// máximo con el extremo redondeado), separación de 2 px entre marcas que se
// tocan, rejilla discreta, leyenda con dos o más series, tooltip al pasar el
// ratón por cada mes y una tabla con los datos debajo de cada gráfica.
//
// Los colores son variables CSS (--chart-*, en index.css) con valores propios
// para el modo claro y el oscuro.
import { useState, useRef, useLayoutEffect } from 'react';
import { formatMoney } from '../../utils/formatters';

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MONTHS_LONG = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
  'septiembre', 'octubre', 'noviembre', 'diciembre'];

export const monthShort = (mes) => {
  const [y, m] = mes.split('-');
  return `${MONTHS[Number(m) - 1]} ${y.slice(2)}`;
};

export const monthLong = (mes, isCurrent = false) => {
  const [y, m] = mes.split('-');
  return `${MONTHS_LONG[Number(m) - 1]} de ${y}${isCurrent ? ' (en curso)' : ''}`;
};

const HEIGHT = 260;
const MARGIN = { top: 16, right: 16, bottom: 28, left: 56 };
const MAX_BAR = 24;
const GAP = 2;
const RADIUS = 4;

// Ancho del contenedor (las gráficas se adaptan a la pantalla)
const useWidth = () => {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    if (!ref.current) return undefined;
    // Medida inicial inmediata (sin esperar al observer) para no pintar un hueco
    setWidth(Math.floor(ref.current.getBoundingClientRect().width));
    const obs = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    obs.observe(ref.current);
    return () => obs.disconnect();
  }, []);
  return [ref, width];
};

// Marcas del eje Y en números redondos (unas 4-5)
const niceTicks = (min, max, count = 4) => {
  if (min === max) {
    max = min === 0 ? 1 : min + Math.abs(min);
  }
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((f) => f * mag).find((s) => s >= raw);
  const start = Math.floor(min / step) * step;
  const end = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = start; v <= end + step / 2; v += step) ticks.push(Math.round(v * 100) / 100);
  return ticks;
};

const numberFmt = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0 });
// Completo por debajo de 10 000; compacto si el eje llega a esa cifra
const axisLabel = (v, compact) =>
  compact ? `${numberFmt.format(v / 1000)} K` : numberFmt.format(v);

// Columna con el extremo de los datos redondeado y la base recta
const barPath = (x, y0, y1, w) => {
  const up = y1 < y0;
  const h = Math.abs(y0 - y1);
  const r = Math.min(RADIUS, h, w / 2);
  if (h < 0.5) return '';
  if (up) {
    return `M${x},${y0} V${y1 + r} Q${x},${y1} ${x + r},${y1} H${x + w - r} Q${x + w},${y1} ${x + w},${y1 + r} V${y0} Z`;
  }
  return `M${x},${y0} V${y1 - r} Q${x},${y1} ${x + r},${y1} H${x + w - r} Q${x + w},${y1} ${x + w},${y1 - r} V${y0} Z`;
};

export const Legend = ({ items }) => (
  <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-gray-600 mb-3">
    {items.map((item) => (
      <li key={item.key} className="flex items-center gap-2">
        <span className="w-3 h-3 rounded-sm flex-shrink-0" style={{ backgroundColor: item.color }} />
        {item.label}
      </li>
    ))}
  </ul>
);

// Tabla con los datos de la gráfica (alternativa accesible y para consultar cifras exactas)
export const DataTable = ({ months, currentMonth, columns, currency }) => {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-3">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="text-sm text-primary-600 hover:text-primary-800 hover:underline"
        aria-expanded={open}
      >
        {open ? 'Ocultar tabla' : 'Ver como tabla'}
      </button>
      {open && (
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200 text-gray-500">
                <th className="text-left font-medium py-1 pr-4">Mes</th>
                {columns.map((c) => (
                  <th key={c.key} className="text-right font-medium py-1 px-2 whitespace-nowrap">{c.label}</th>
                ))}
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {months.map((mes, i) => (
                <tr key={mes} className="border-b border-gray-100">
                  <td className="py-1 pr-4 text-gray-700 whitespace-nowrap">{monthLong(mes, mes === currentMonth)}</td>
                  {columns.map((c) => (
                    <td key={c.key} className="text-right py-1 px-2 text-gray-900 whitespace-nowrap">
                      {c.values[i] === null ? '—' : formatMoney(c.values[i], currency)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

// Marco común: ejes, rejilla, etiquetas de meses, zonas de hover y tooltip
const ChartFrame = ({ months, currentMonth, domain, currency, label, renderMarks, tooltipRows, crosshair }) => {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState(null);

  const plotW = Math.max(0, width - MARGIN.left - MARGIN.right);
  const plotH = HEIGHT - MARGIN.top - MARGIN.bottom;
  const ticks = niceTicks(domain[0], domain[1]);
  const yMin = ticks[0];
  const yMax = ticks[ticks.length - 1];
  const y = (v) => MARGIN.top + plotH - ((v - yMin) / (yMax - yMin || 1)) * plotH;
  const band = months.length ? plotW / months.length : 0;
  const bandX = (i) => MARGIN.left + i * band;
  const compact = Math.max(Math.abs(yMin), Math.abs(yMax)) >= 10000;
  // Si no caben todas las etiquetas de meses, mostrar una de cada N
  const labelEvery = Math.max(1, Math.ceil(44 / (band || 1)));

  return (
    <div ref={ref} className="relative w-full" style={{ height: HEIGHT }} onMouseLeave={() => setHover(null)}>
      {width > 0 && (
        <svg width={width} height={HEIGHT} role="img" aria-label={label} className="block">
          {/* Rejilla y eje Y */}
          {ticks.map((t) => (
            <g key={t}>
              <line
                x1={MARGIN.left}
                x2={width - MARGIN.right}
                y1={y(t)}
                y2={y(t)}
                stroke={t === 0 ? 'var(--chart-axis)' : 'var(--chart-grid)'}
                strokeWidth="1"
                shapeRendering="crispEdges"
              />
              <text
                x={MARGIN.left - 8}
                y={y(t)}
                dy="0.32em"
                textAnchor="end"
                className="fill-current text-gray-500 tabular-nums"
                fontSize="12"
              >
                {axisLabel(t, compact)}
              </text>
            </g>
          ))}

          {/* Línea vertical del mes señalado (gráficas de línea) */}
          {crosshair && hover !== null && (
            <line
              x1={bandX(hover) + band / 2}
              x2={bandX(hover) + band / 2}
              y1={MARGIN.top}
              y2={MARGIN.top + plotH}
              stroke="var(--chart-axis)"
              strokeWidth="1"
            />
          )}

          {renderMarks({ y, band, bandX, hover })}

          {/* Meses */}
          {months.map((mes, i) =>
            i % labelEvery === (months.length - 1) % labelEvery ? (
              <text
                key={mes}
                x={bandX(i) + band / 2}
                y={HEIGHT - 8}
                textAnchor="middle"
                className="fill-current text-gray-500"
                fontSize="12"
              >
                {monthShort(mes)}
              </text>
            ) : null
          )}

          {/* Zonas de hover: todo el alto de cada mes (más grandes que la marca) */}
          {months.map((mes, i) => (
            <rect
              key={mes}
              x={bandX(i)}
              y={MARGIN.top}
              width={band}
              height={plotH}
              fill="transparent"
              onMouseEnter={() => setHover(i)}
              onTouchStart={() => setHover(i)}
            />
          ))}
        </svg>
      )}

      {hover !== null && width > 0 && (
        <div
          className="pointer-events-none absolute z-10 bg-surface border border-gray-200 rounded-lg shadow-lg px-3 py-2 text-sm"
          style={{
            top: MARGIN.top,
            ...(bandX(hover) + band / 2 > width / 2
              ? { right: width - bandX(hover) + 8 }
              : { left: bandX(hover) + band + 8 }),
          }}
        >
          <p className="font-medium text-gray-900 mb-1 whitespace-nowrap">
            {monthLong(months[hover], months[hover] === currentMonth)}
          </p>
          {tooltipRows(hover).map((row) => (
            <p key={row.key} className="flex items-center gap-2 text-gray-700 whitespace-nowrap">
              {row.color && <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: row.color }} />}
              <span className="flex-1">{row.label}</span>
              {row.value !== null && (
                <span className="font-medium text-gray-900 tabular-nums ml-3">{formatMoney(row.value, currency)}</span>
              )}
            </p>
          ))}
        </div>
      )}
    </div>
  );
};

/**
 * Columnas. series: [{ key, label, color, values }]
 *  - mode 'grouped': una columna por serie en cada mes
 *  - mode 'stacked': segmentos apilados (valores >= 0); el tooltip incluye el total
 *  - signed: una serie con valores positivos y negativos; colorFor(v) elige el color
 */
export const ColumnChart = ({ months, currentMonth, series, mode = 'grouped', currency, label, colorFor, totalLabel }) => {
  const sums = months.map((_, i) => series.reduce((a, s) => a + s.values[i], 0));
  const all = mode === 'stacked' ? sums : series.flatMap((s) => s.values);
  const domain = [Math.min(0, ...all), Math.max(0, ...all)];

  return (
    <ChartFrame
      months={months}
      currentMonth={currentMonth}
      domain={domain}
      currency={currency}
      label={label}
      tooltipRows={(i) => {
        const rows = series
          .filter((s) => mode !== 'stacked' || s.values[i] !== 0)
          .map((s) => ({ key: s.key, label: s.label, color: colorFor ? colorFor(s.values[i]) : s.color, value: s.values[i] }));
        // Apiladas: de arriba abajo, como se ven, y el total al final
        return mode === 'stacked'
          ? [...rows.reverse(), { key: '_total', label: totalLabel || 'Total', value: sums[i] }]
          : rows;
      }}
      renderMarks={({ y, band, bandX, hover }) =>
        months.map((mes, i) => {
          const dim = hover !== null && hover !== i ? 0.45 : 1;

          if (mode === 'stacked') {
            const w = Math.min(MAX_BAR, band * 0.6);
            const x = bandX(i) + (band - w) / 2;
            let acc = 0;
            const visible = series.filter((s) => s.values[i] > 0);
            return (
              <g key={mes} opacity={dim}>
                {visible.map((s, k) => {
                  const y0 = y(acc);
                  acc += s.values[i];
                  const isTop = k === visible.length - 1;
                  // 2 px de separación con el segmento de encima
                  const y1 = isTop ? y(acc) : Math.min(y0, y(acc) + GAP);
                  return isTop ? (
                    <path key={s.key} d={barPath(x, y0, y1, w)} fill={s.color} />
                  ) : (
                    <rect key={s.key} x={x} y={y1} width={w} height={Math.max(0, y0 - y1)} fill={s.color} />
                  );
                })}
              </g>
            );
          }

          const n = series.length;
          const w = Math.min(MAX_BAR, (band * 0.7 - GAP * (n - 1)) / n);
          const groupW = w * n + GAP * (n - 1);
          const x0 = bandX(i) + (band - groupW) / 2;
          return (
            <g key={mes} opacity={dim}>
              {series.map((s, k) => {
                const v = s.values[i];
                return (
                  <path
                    key={s.key}
                    d={barPath(x0 + k * (w + GAP), y(0), y(v), w)}
                    fill={colorFor ? colorFor(v) : s.color}
                  />
                );
              })}
            </g>
          );
        })
      }
    />
  );
};

/**
 * Línea de una serie, con un velo suave debajo y un punto con su valor al final.
 * Los valores null (sin datos ese mes, p. ej. antes de crear la primera cuenta)
 * no se dibujan: la línea empieza en el primer mes con datos.
 */
export const LineChart = ({ months, currentMonth, values, color, currency, label, seriesLabel, emptyLabel }) => {
  const present = values.filter((v) => v !== null);
  const min = Math.min(0, ...present);
  const max = Math.max(0, ...present);

  return (
    <ChartFrame
      months={months}
      currentMonth={currentMonth}
      domain={[min, max]}
      currency={currency}
      label={label}
      crosshair
      tooltipRows={(i) => (values[i] === null
        ? [{ key: 'v', label: emptyLabel || 'Sin datos', value: null }]
        : [{ key: 'v', label: seriesLabel, color, value: values[i] }])}
      renderMarks={({ y, band, bandX, hover }) => {
        const first = values.findIndex((v) => v !== null);
        if (first === -1) return null;
        const pts = values.map((v, i) => (v === null ? null : [bandX(i) + band / 2, y(v)]));
        const drawn = pts.slice(first);
        const line = drawn.map(([px, py], i) => `${i ? 'L' : 'M'}${px},${py}`).join(' ');
        const area = `${line} L${drawn[drawn.length - 1][0]},${y(0)} L${drawn[0][0]},${y(0)} Z`;
        const last = drawn[drawn.length - 1];
        const mark = hover !== null ? pts[hover] : last;
        return (
          <g>
            <path d={area} fill={color} opacity="0.1" />
            <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
            {mark && <circle cx={mark[0]} cy={mark[1]} r="5" fill={color} stroke="rgb(var(--surface))" strokeWidth="2" />}
            {hover === null && (
              <text
                x={last[0]}
                y={last[1] - 12}
                textAnchor="end"
                className="fill-current text-gray-900 tabular-nums"
                fontSize="12"
                fontWeight="600"
              >
                {formatMoney(present[present.length - 1], currency)}
              </text>
            )}
          </g>
        );
      }}
    />
  );
};
