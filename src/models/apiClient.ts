import { loadOfflineSnapshot, saveOfflineSnapshot } from './offlineSyncModel';

// Keep auth session token strictly in JS memory (never persisted to localStorage/sessionStorage)
let memoryAuthToken: string | null = null;

export function setAuthToken(token: string | null): void {
  memoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return memoryAuthToken;
}

export class ApiError extends Error {
  status: number;
  payload?: Record<string, unknown>;
  constructor(message: string, status: number, payload?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.payload = payload;
  }
}

export async function apiRequest<T>(
  url: string,
  options: RequestInit & { cacheKey?: string } = {}
): Promise<T> {
  const { cacheKey, headers, ...rest } = options;
  const reqHeaders = new Headers(headers);
  if (memoryAuthToken && !reqHeaders.has('Authorization')) {
    reqHeaders.set('Authorization', `Bearer ${memoryAuthToken}`);
  }
  if (!(rest.body instanceof FormData) && rest.body && !reqHeaders.has('Content-Type')) {
    reqHeaders.set('Content-Type', 'application/json');
  }

  try {
    const res = await fetch(url, { ...rest, headers: reqHeaders });
    const text = await res.text();
    let json: Record<string, unknown> = {};
    try {
      json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      json = {};
    }

    if (!res.ok) {
      throw new ApiError(
        typeof json.error === 'string' ? json.error : `Erreur HTTP ${res.status}`,
        res.status,
        json
      );
    }

    if (cacheKey && (!rest.method || rest.method.toUpperCase() === 'GET')) {
      saveOfflineSnapshot(cacheKey, json);
    }
    return json as T;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (cacheKey && (!rest.method || rest.method.toUpperCase() === 'GET')) {
      const cached = loadOfflineSnapshot<T>(cacheKey);
      if (cached) return cached;
    }
    throw new ApiError('Connexion indisponible. Les données hors connexion seront synchronisées au retour du réseau.', 0);
  }
}

export function getAuthenticatedFileUrl(apiPath: string): string {
  const sep = apiPath.includes('?') ? '&' : '?';
  return memoryAuthToken ? `${apiPath}${sep}token=${encodeURIComponent(memoryAuthToken)}` : apiPath;
}
