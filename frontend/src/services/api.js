import axios from 'axios';

// Detectar automáticamente la URL base según el hostname
const getApiUrl = () => {
  if (import.meta.env.VITE_API_URL) {
    return import.meta.env.VITE_API_URL;
  }
  
  // Usar ruta relativa para que nginx del frontend haga de proxy
  return '/api';
};

const API_URL = getApiUrl();

const api = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Interceptor para agregar token a las peticiones
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Endpoints públicos cuyo 401 significa "datos incorrectos", no "sesión caducada".
// No deben redirigir: la recarga borraría el mensaje de error antes de verse.
const PUBLIC_AUTH_ENDPOINTS = [
  '/auth/login',
  '/auth/verify-2fa',
  '/auth/register',
  '/auth/request-password-reset',
  '/auth/reset-password',
];

// Interceptor para manejar errores
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const isPublicAuth = PUBLIC_AUTH_ENDPOINTS.includes(error.config?.url);

    if (error.response?.status === 401 && !isPublicAuth) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      window.location.href = '/login';
    }
    return Promise.reject(error);
  }
);

// Auth
export const authAPI = {
  register: (data) => api.post('/auth/register', data),
  login: (data) => api.post('/auth/login', data),
  verify2FA: (data) => api.post('/auth/verify-2fa', data),
  requestPasswordReset: (data) => api.post('/auth/request-password-reset', data),
  resetPassword: (data) => api.post('/auth/reset-password', data),
  validateSession: () => api.get('/auth/validate'),
  logout: () => api.post('/auth/logout'),
};

// User
export const userAPI = {
  getProfile: () => api.get('/user/profile'),
  updateProfile: (data) => api.put('/user/profile', data),
  changePassword: (data) => api.put('/user/change-password', data),
  uploadProfilePhoto: (formData) => api.post('/user/profile-photo', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  }),
  toggle2FA: (data) => api.put('/user/toggle-2fa', data),
  requestAdmin: () => api.post('/user/request-admin'),
  deleteAccount: (data) => api.delete('/user/account', { data }),
};

// Accounts
export const accountsAPI = {
  create: (data) => api.post('/accounts', data),
  getAll: (params) => api.get('/accounts', { params }),
  update: (id, data) => api.put(`/accounts/${id}`, data),
  delete: (id) => api.delete(`/accounts/${id}`),
  getSummary: () => api.get('/accounts/summary'),
};

// Movements
export const movementsAPI = {
  create: (formData) => api.post('/movements', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  }),
  createTransfer: (formData) => api.post('/movements/transfer', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  }),
  getAll: (params) => api.get('/movements', { params }),
  update: (id, formData) => api.put(`/movements/${id}`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  }),
  delete: (id) => api.delete(`/movements/${id}`),
  deleteAttachment: (id) => api.delete(`/movements/${id}/attachment`),
  getAttachment: (id) => api.get(`/movements/${id}/attachment`, { responseType: 'blob' }),
  getStats: (params) => api.get('/movements/stats', { params }),
  exportCSV: (params) => api.get('/movements/export/csv', { 
    params,
    responseType: 'blob' 
  }),
  exportJSON: (params) => api.get('/movements/export/json', { 
    params,
    responseType: 'blob' 
  }),
  import: (formData, onUploadProgress) => api.post('/movements/import', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    onUploadProgress,
  }),
  importCSV: (formData, onUploadProgress) => api.post('/movements/import/csv', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    onUploadProgress,
  }),
};

// Tags
export const tagsAPI = {
  getAll: () => api.get('/tags'),
};

// Categorías de movimientos
export const categoriesAPI = {
  getAll: () => api.get('/categories'),
};

// Resumen mensual
export const summaryAPI = {
  get: (mes) => api.get('/summary', { params: mes ? { mes } : {} }),
  setEmail: (activo) => api.put('/summary/email', { activo }),
  sendTest: (mes) => api.post('/summary/email/test', { mes }),
};

// Presupuestos por categoría (mes: AAAA-MM; sin mes = el actual)
export const budgetsAPI = {
  get: (mes) => api.get('/budgets', { params: mes ? { mes } : {} }),
  create: (data) => api.post('/budgets', data),
  update: (id, importe) => api.put(`/budgets/${id}`, { importe }),
  delete: (id) => api.delete(`/budgets/${id}`),
};

// Gráficas de evolución
export const chartsAPI = {
  get: (meses) => api.get('/charts', { params: { meses } }),
};

// IA (Google Gemini): clave y sugerencias de categorías
export const analysisAPI = {
  getConfig: () => api.get('/analysis/config'),
  saveKey: (data) => api.put('/analysis/key', data),
  deleteKey: () => api.delete('/analysis/key'),
  suggest: (data) => api.post('/analysis/suggest', data),
  apply: (data) => api.post('/analysis/apply', data),
};

// Admin
export const adminAPI = {
  getUsers: (params) => api.get('/admin/users', { params }),
  changeUserRole: (data) => api.put('/admin/users/role', data),
  updateUser: (data) => api.put('/admin/users/update', data),
  deleteUser: (data) => api.delete('/admin/users', { data }),
  getActivityLog: (params) => api.get('/admin/activity-log', { params }),
  getStats: () => api.get('/admin/stats'),
  createTag: (data) => api.post('/admin/tags', data),
  updateTag: (id, data) => api.put(`/admin/tags/${id}`, data),
  deleteTag: (id) => api.delete(`/admin/tags/${id}`),
  createCategory: (data) => api.post('/admin/categories', data),
  updateCategory: (id, data) => api.put(`/admin/categories/${id}`, data),
  deleteCategory: (id) => api.delete(`/admin/categories/${id}`),
  mergeCategory: (id, data) => api.post(`/admin/categories/${id}/merge`, data),
};

export default api;

// Abre el adjunto de un movimiento en una pestaña nueva. Los adjuntos ya no
// son públicos: se descargan con el token de sesión y se muestran desde la
// memoria del navegador. La pestaña se abre antes de la descarga porque, si
// se abre después de un await, algunos navegadores (Safari en iOS) la bloquean.
export const openAttachment = async (movementId) => {
  const ventana = window.open('', '_blank');
  try {
    const response = await movementsAPI.getAttachment(movementId);
    const url = URL.createObjectURL(response.data);
    if (ventana) {
      ventana.location.href = url;
    } else {
      window.location.href = url;
    }
    // Liberar la memoria cuando la pestaña ya lo ha cargado
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (error) {
    ventana?.close();
    throw error;
  }
};
