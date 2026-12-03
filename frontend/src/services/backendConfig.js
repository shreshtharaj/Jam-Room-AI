const trimTrailingSlashes = (url) => url.replace(/\/+$/, '');

const legacyBackendUrl = import.meta.env.VITE_BACKEND_URL?.trim();
const configuredApiUrl = import.meta.env.VITE_API_URL?.trim() || legacyBackendUrl;
const configuredSocketUrl = import.meta.env.VITE_WS_URL?.trim() || legacyBackendUrl;
const backendHost = window.location.hostname || 'localhost';
const backendPort = window.location.port;
const isLocalhost = backendHost === 'localhost' || backendHost === '127.0.0.1';

const localNetworkBackendUrl = `https://${backendHost}:3444`;
const defaultBackendUrl = isLocalhost
  ? 'http://localhost:3001'
  : backendPort === '3444'
    ? window.location.origin
    : backendPort === '5173'
      ? localNetworkBackendUrl
      : window.location.origin;

const configuredApiBaseUrl = configuredApiUrl
  ? trimTrailingSlashes(configuredApiUrl).replace(/\/api$/i, '')
  : null;

export const API_BASE_URL = configuredApiUrl
  ? `${trimTrailingSlashes(configuredApiUrl).replace(/\/api$/i, '')}/api`
  : `${defaultBackendUrl}/api`;

export const SOCKET_URL = configuredSocketUrl
  ? trimTrailingSlashes(configuredSocketUrl)
  : configuredApiBaseUrl === null
    ? defaultBackendUrl
    : configuredApiBaseUrl || window.location.origin;
