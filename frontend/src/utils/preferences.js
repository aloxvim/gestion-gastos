// Preferencias de visualización guardadas en este navegador (como el tema)

const MARCA_MES_KEY = 'presupuestos_marca_mes';

// Marca en las barras de presupuesto en qué punto del mes estás. Desactivada
// por defecto: sin explicar, la raya no se entiende
export const getBudgetPaceMarker = () => {
  try {
    return localStorage.getItem(MARCA_MES_KEY) === '1';
  } catch {
    return false;
  }
};

export const setBudgetPaceMarker = (activo) => {
  try {
    localStorage.setItem(MARCA_MES_KEY, activo ? '1' : '0');
  } catch {
    // Sin acceso a localStorage: no se guarda
  }
};
