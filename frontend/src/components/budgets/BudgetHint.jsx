import { useEffect, useRef, useState } from 'react';
import { budgetsAPI } from '../../services/api';
import { formatMoney } from '../../utils/formatters';

// Mismo umbral que el color amarillo de las barras (budgetLevel en BudgetProgress.jsx)
const UMBRAL_AVISO = 75;

const toCents = (n) => Math.round((Number(n) || 0) * 100);

// Línea bajo la cantidad del formulario de movimientos: cómo quedaría el
// presupuesto de la categoría con este gasto. Solo aparece en gastos con una
// categoría que tenga presupuesto ese mes y en esa moneda. Si los presupuestos
// no se pueden cargar, no muestra nada y el formulario funciona igual.
export const BudgetHint = ({ isOpen, tipo, idCategoria, cantidad, fecha, account, accounts, movement }) => {
  const [estados, setEstados] = useState({}); // { 'AAAA-MM': estado[] }
  const pedidos = useRef(new Set());
  const mes = (fecha || '').slice(0, 7);
  const aplica = isOpen && tipo === 'retirada' && Boolean(idCategoria) && /^\d{4}-\d{2}$/.test(mes);

  // Datos frescos cada vez que se abre el formulario
  useEffect(() => {
    if (!isOpen) {
      setEstados({});
      pedidos.current = new Set();
    }
  }, [isOpen]);

  useEffect(() => {
    if (!aplica || pedidos.current.has(mes)) return;
    pedidos.current.add(mes);
    budgetsAPI.get(mes)
      .then((res) => setEstados((prev) => ({ ...prev, [mes]: res.data.data.estado })))
      .catch(() => setEstados((prev) => ({ ...prev, [mes]: [] })));
  }, [aplica, mes]);

  if (!aplica || !estados[mes]) return null;

  const moneda = account?.moneda || 'EUR';
  const item = estados[mes].find(
    (p) => String(p.id_categoria) === String(idCategoria) && p.moneda === moneda
  );
  if (!item) return null;

  // Al editar, el importe original ya está dentro de lo gastado si contaba
  // para este mismo presupuesto: se resta para no contarlo dos veces
  let gastadoCents = toCents(item.gastado);
  if (movement && movement.tipo === 'retirada' && !movement.id_transferencia
    && String(movement.id_categoria) === String(item.id_categoria)
    && (movement.fecha_movimiento || '').slice(0, 7) === mes) {
    const cuentaOriginal = accounts.find((a) => String(a.id) === String(movement.id_cuenta));
    if ((cuentaOriginal?.moneda || 'EUR') === item.moneda) {
      gastadoCents -= toCents(movement.cantidad);
    }
  }

  const importeCents = toCents(item.importe);
  const esteCents = Math.max(toCents(cantidad), 0);
  const totalCents = gastadoCents + esteCents;
  const pct = importeCents > 0 ? Math.round((totalCents * 100) / importeCents) : 0;
  const money = (cents) => formatMoney(cents / 100, item.moneda);
  // "Regalos (Navidad)" si la excepción del mes tiene motivo
  const nombre = item.motivo ? `${item.categoria} (${item.motivo})` : item.categoria;

  let className = 'text-gray-500';
  let texto;
  if (esteCents === 0) {
    texto = `Presupuesto de ${nombre}: llevas ${money(gastadoCents)} de ${money(importeCents)} este mes.`;
  } else if (totalCents > importeCents) {
    className = 'text-red-600';
    texto = `Con este gasto te pasarías ${money(totalCents - importeCents)} del presupuesto de ${nombre} (${money(totalCents)} de ${money(importeCents)}).`;
  } else if (pct >= UMBRAL_AVISO) {
    className = 'text-yellow-600';
    texto = `Con este gasto llegarías al ${pct} % del presupuesto de ${nombre} (${money(totalCents)} de ${money(importeCents)}).`;
  } else {
    texto = `Presupuesto de ${nombre}: con este gasto llevarías ${money(totalCents)} de ${money(importeCents)} (${pct} %).`;
  }

  return (
    <p className={`text-sm -mt-2 ${className}`} role="status" aria-live="polite">
      {texto}
    </p>
  );
};
