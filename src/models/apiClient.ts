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
      const message =
        typeof json.error === 'string'
          ? json.error
          : res.status === 404 && url.startsWith('/api/')
            ? 'Le service de connexion SORA n’est pas disponible pour le moment.'
            : `Erreur HTTP ${res.status}`;
      throw new ApiError(message, res.status, json);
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

export async function downloadAuthenticatedFile(apiPath: string, fallbackFilename: string): Promise<void> {
  const reqHeaders = new Headers();
  if (memoryAuthToken) {
    reqHeaders.set('Authorization', `Bearer ${memoryAuthToken}`);
  }
  const res = await fetch(apiPath, { method: 'GET', headers: reqHeaders });
  if (!res.ok) {
    let message = `Erreur HTTP ${res.status}`;
    try {
      const data = (await res.json()) as { error?: string };
      if (typeof data.error === 'string') message = data.error;
    } catch {
      // ignore non-JSON body
    }
    throw new ApiError(message, res.status);
  }
  const blob = await res.blob();
  const blobUrl = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement('a');
    anchor.href = blobUrl;
    anchor.download = fallbackFilename || 'document';
    anchor.rel = 'noopener noreferrer';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
  }
}

export async function requestScopedMediaUrl(
  resourceType: 'document' | 'video',
  resourceId: number,
  options?: { inline?: boolean }
): Promise<string> {
  const { token } = await apiRequest<{ token: string; expiresAt: number }>('/api/media-token', {
    method: 'POST',
    body: JSON.stringify({ resource_type: resourceType, resource_id: resourceId }),
  });
  if (resourceType === 'video') {
    return `/api/videos/${resourceId}/stream?mt=${encodeURIComponent(token)}`;
  }
  const inlineParam = options?.inline ? 'inline=true&' : '';
  return `/api/documents/${resourceId}/download?${inlineParam}mt=${encodeURIComponent(token)}`;
}
