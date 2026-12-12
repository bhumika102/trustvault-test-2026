import axios, { AxiosError } from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api';

// Held strictly in memory (never in localStorage or sessionStorage)
let inMemoryCsrfToken: string | null = null;

export function setCsrfToken(token: string | null): void {
  inMemoryCsrfToken = token;
}

export function getCsrfToken(): string | null {
  return inMemoryCsrfToken;
}

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  timeout: 30000,
});

apiClient.interceptors.request.use((config) => {
  const method = (config.method ?? 'get').toUpperCase();
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) && inMemoryCsrfToken) {
    config.headers.set('X-CSRF-Token', inMemoryCsrfToken);
  }
  return config;
});

interface ApiErrorBody {
  error?: {
    code?: string;
    message?: string;
    details?: Array<{ path?: string; message?: string }>;
  };
}

export function getErrorMessage(err: unknown, fallback = 'An unexpected error occurred'): string {
  if (err instanceof AxiosError) {
    const data = err.response?.data as ApiErrorBody | undefined;
    const details = data?.error?.details;
    if (Array.isArray(details) && details.length > 0) {
      return details.map((d) => d.message).filter(Boolean).join('. ');
    }
    if (data?.error?.message) {
      return data.error.message;
    }
    if (err.message) {
      return err.message;
    }
  } else if (err instanceof Error && err.message) {
    return err.message;
  }
  return fallback;
}
