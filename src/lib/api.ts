// Centralized API client — uses live PostgreSQL backend when configured,
// and seamlessly falls back to browser-local trial storage (localStorage)
// when deployed statically (e.g. Netlify without DATABASE_URL yet).

import { handleLocalApiRequest, LocalApiError } from './localApi.ts';

let inMemoryToken: string | null = null;
let tokenRefresher: (() => Promise<string | null>) | null = null;
let backendMode: 'unknown' | 'remote' | 'local' = 'unknown';
let backendProbePromise: Promise<'remote' | 'local'> | null = null;

export function setApiToken(token: string | null) {
  inMemoryToken = token;
}

export function setTokenRefresher(fn: (() => Promise<string | null>) | null) {
  tokenRefresher = fn;
}

export function getApiToken(): string | null {
  return inMemoryToken;
}

function getDeviceId(): string {
  const key = 'ringo_device_id';
  let id = localStorage.getItem(key);
  if (!id) {
    id = `dev-${crypto.randomUUID ? crypto.randomUUID() : Date.now()}`;
    localStorage.setItem(key, id);
  }
  return id;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

const API_BASE = ((import.meta.env.VITE_API_BASE_URL as string | undefined) || '').replace(/\/+$/, '');

function resolveApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  return `${API_BASE}${path}`;
}

export function isLocalBackendMode(): boolean {
  return backendMode === 'local';
}

export async function ensureBackendMode(): Promise<'remote' | 'local'> {
  return detectBackendMode();
}

async function detectBackendMode(): Promise<'remote' | 'local'> {
  if (backendMode !== 'unknown') return backendMode;
  if (typeof navigator !== 'undefined' && !navigator.onLine && !API_BASE) {
    backendMode = 'local';
    return 'local';
  }
  if (!backendProbePromise) {
    backendProbePromise = (async () => {
      try {
        const res = await fetch(resolveApiUrl('/api/health'), {
          method: 'GET',
          headers: { Accept: 'application/json' },
        });
        const ct = res.headers.get('content-type') || '';
        if (res.ok && ct.includes('application/json')) {
          const data = (await res.json().catch(() => null)) as {
            status?: string;
            databaseConfigured?: boolean;
          } | null;
          if (data?.status === 'ok' && data.databaseConfigured === true) {
            backendMode = 'remote';
            return 'remote';
          }
        }
      } catch {
        // Network / static hosting / Capacitor APK without backend -> use local mode
      }
      backendMode = 'local';
      return 'local';
    })();
  }
  return backendProbePromise;
}

async function invokeLocal<T>(
  path: string,
  options: { method?: string; body?: unknown; token?: string | null },
): Promise<T> {
  try {
    return await handleLocalApiRequest<T>(path, {
      method: options.method,
      body: options.body,
      token: options.token,
      deviceId: getDeviceId(),
    });
  } catch (err) {
    if (err instanceof LocalApiError) {
      throw new ApiError(err.message, err.status);
    }
    throw new ApiError((err as Error)?.message || 'حدث خطأ أثناء تنفيذ العملية محلياً', 500);
  }
}

export async function apiRequest<T = unknown>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    tokenOverride?: string;
  } = {},
): Promise<T> {
  let token = options.tokenOverride ?? inMemoryToken;
  if (!token && tokenRefresher) {
    token = await tokenRefresher();
  }

  const mode = await detectBackendMode();
  if (mode === 'local') {
    return invokeLocal<T>(path, {
      method: options.method,
      body: options.body,
      token,
    });
  }

  const headers: Record<string, string> = {
    'X-Device-Id': getDeviceId(),
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetch(resolveApiUrl(path), {
      method: options.method || (options.body !== undefined ? 'POST' : 'GET'),
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError('تعذر الاتصال بالخادم — تحقق من اتصال الإنترنت', 0);
  }

  const ct = res.headers.get('content-type') || '';
  // If remote unexpectedly returns 503 (unconfigured DB) or non-JSON 404 HTML, switch to local trial mode seamlessly
  if (res.status === 503 || (res.status === 404 && !ct.includes('application/json'))) {
    backendMode = 'local';
    return invokeLocal<T>(path, {
      method: options.method,
      body: options.body,
      token,
    });
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      (data as { error?: string })?.error || `حدث خطأ من الخادم (${res.status})`,
      res.status,
    );
  }
  return data as T;
}

const photoCache = new Map<number, string>();

export async function fetchProtectedPhoto(photoId: number): Promise<string | null> {
  if (photoCache.has(photoId)) return photoCache.get(photoId)!;
  try {
    const res = await apiRequest<{ dataBase64: string }>(`/api/photos/${photoId}`);
    if (res.dataBase64) {
      photoCache.set(photoId, res.dataBase64);
      return res.dataBase64;
    }
    return null;
  } catch {
    return null;
  }
}
