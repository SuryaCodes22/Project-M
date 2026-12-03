import axios from 'axios';

const API_BASE_URL = 'http://localhost:8000/api/v1';

const api = axios.create({
  baseURL: API_BASE_URL,
});

export const tokenStore = {
  getAccess: () => localStorage.getItem('access_token'),
  getRefresh: () => localStorage.getItem('refresh_token'),
  set: (access, refresh) => {
    localStorage.setItem('access_token', access);
    if (refresh) localStorage.setItem('refresh_token', refresh);
  },
  clear: () => {
    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
  },
};

// Logged-out endpoints (login, sign-up, password reset, email check) never get the token:
// an old expired token would make them fail.
const isPublicAuthCall = (url = '') => url.includes('/auth/') || url.includes('/users/check_email/');

api.interceptors.request.use((config) => {
  const token = tokenStore.getAccess();
  if (token && !isPublicAuthCall(config.url)) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Access tokens are short-lived. When one expires, get a new one with the
// refresh token and retry the request once. Parallel requests share one refresh.
let refreshPromise = null;

const refreshAccessToken = async () => {
  const refresh = tokenStore.getRefresh();
  if (!refresh) throw new Error('No refresh token');
  const response = await axios.post(`${API_BASE_URL}/auth/token/refresh/`, { refresh });
  tokenStore.set(response.data.access, response.data.refresh);
  return response.data.access;
};

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;
    if (error.response?.status === 401 && original && !isPublicAuthCall(original.url)) {
      if (!original._retried && tokenStore.getRefresh()) {
        original._retried = true;
        try {
          refreshPromise = refreshPromise || refreshAccessToken();
          const access = await refreshPromise;
          original.headers.Authorization = `Bearer ${access}`;
          return api(original);
        } catch {
          // refresh token expired or invalid → fall through to sign-in
        } finally {
          refreshPromise = null;
        }
      }
      tokenStore.clear();
      window.location.href = '/auth';
    }
    return Promise.reject(error);
  }
);

export default api;
