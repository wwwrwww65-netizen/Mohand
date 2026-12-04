// Centralized API client — Auth token kept strictly in memory (never localStorage)

let inMemoryToken: string | null = null;
let tokenRefresher: (() => Promise<string | null>) | null = null;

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
