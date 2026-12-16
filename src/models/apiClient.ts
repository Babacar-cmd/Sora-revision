import { auth, logOut, signInWithGoogle } from '../firebase';
import { loadOfflineSnapshot, saveOfflineSnapshot } from './offlineSyncModel';
import type { AcademicProfile, AuthUser } from './sora';

export class ApiError extends Error {
  status: number;
  payload?: Record<string, unknown>;
  constructor(message: string, status: number, payload?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.payload = payload;
  }
}

let memoryAuthToken: string | null = null;

export function setAuthToken(token: string | null): void {
  memoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return memoryAuthToken;
}

async function getBearerHeaders(initHeaders?: HeadersInit, body?: BodyInit | null): Promise<Headers> {
  const headers = new Headers(initHeaders);
  await auth.authStateReady();
  const currentUser = auth.currentUser;
  if (currentUser) {
    const idToken = await currentUser.getIdToken();
    headers.set('Authorization', `Bearer ${idToken}`);
  }
  if (typeof body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return headers;
}

export async function apiRequest<T>(
  url: string,
  options: RequestInit & { cacheKey?: string } = {}
): Promise<T> {
  const { cacheKey, method = 'GET', body, ...rest } = options;

  try {
    const headers = await getBearerHeaders(rest.headers, body);
    const response = await fetch(url, {
      ...rest,
      method,
      body,
      headers,
    });

    const contentType = response.headers.get('content-type') || '';
    const isJson = contentType.includes('application/json');
    const data = isJson ? await response.json() : await response.text();

    if (!response.ok) {
      const payload = typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : undefined;
      const rawText = typeof data === 'string' && !data.trim().startsWith('<') ? data.trim() : '';
      const fallbackMessage =
        response.status === 405
          ? 'Le serveur API n’est pas actif sur cette adresse (erreur 405). Redéploie le projet avec la route /api.'
          : `Erreur serveur (${response.status}).`;
      const message =
        (payload && typeof payload.error === 'string' && payload.error) ||
        rawText ||
        fallbackMessage;
      throw new ApiError(message, response.status, payload);
    }

    if (url.startsWith('/api/') && !isJson) {
      throw new ApiError(
        'Le serveur API SORA est indisponible sur cet hébergement (réponse HTML reçue au lieu de JSON).',
        503
      );
    }

    if (cacheKey && method.toUpperCase() === 'GET') {
      saveOfflineSnapshot(cacheKey, data);
    }
    return data as T;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (cacheKey && method.toUpperCase() === 'GET') {
      const cached = loadOfflineSnapshot<T>(cacheKey);
      if (cached) return cached;
    }
    throw err;
  }
}

export async function loadSessionForCurrentUser(): Promise<{
  user: AuthUser;
  profile: AcademicProfile | null;
} | null> {
  await auth.authStateReady();
  if (!auth.currentUser) return null;
  try {
    return await apiRequest<{ user: AuthUser; profile: AcademicProfile | null }>('/api/auth/me');
  } catch (err) {
    if (err instanceof ApiError && (err.status === 401 || err.status === 404)) {
      return null;
    }
    if (err instanceof ApiError && err.status === 403) {
      await logOut().catch(() => undefined);
      throw err;
    }
    throw err;
  }
}

export async function installAdminWithGoogle(override?: {
  firstName?: string;
  lastName?: string;
}): Promise<{ user: AuthUser; profile: AcademicProfile | null }> {
  await signInWithGoogle();
  try {
    return await apiRequest<{ user: AuthUser; profile: AcademicProfile | null }>('/api/auth/install-admin', {
      method: 'POST',
      body: JSON.stringify(override || {}),
    });
  } catch (err) {
    if (err instanceof ApiError && (err.status === 403 || err.status === 409)) {
      await logOut().catch(() => undefined);
    }
    throw err;
  }
}

export async function signInOrRegisterStudentWithGoogle(): Promise<{
  user: AuthUser;
  profile: AcademicProfile | null;
  isNew: boolean;
}> {
  await signInWithGoogle();
  try {
    return await apiRequest<{ user: AuthUser; profile: AcademicProfile | null; isNew: boolean }>('/api/auth/google', {
      method: 'POST',
      body: JSON.stringify({}),
    });
  } catch (err) {
    if (err instanceof ApiError && (err.status === 403 || err.status === 409)) {
      await logOut().catch(() => undefined);
    }
    throw err;
  }
}

export async function downloadAuthenticatedFile(apiPath: string, fallbackFilename: string): Promise<void> {
  const headers = await getBearerHeaders();
  const response = await fetch(apiPath, { headers });
  if (!response.ok) {
    throw new ApiError('Fichier introuvable ou accès refusé.', response.status);
  }
  const blob = await response.blob();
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
  const apiPath =
    resourceType === 'video'
      ? `/api/videos/${resourceId}/stream`
      : `/api/documents/${resourceId}/download${options?.inline ? '?inline=1' : ''}`;
  const headers = await getBearerHeaders();
  const response = await fetch(apiPath, { headers });
  if (!response.ok) {
    throw new ApiError('Aperçu indisponible.', response.status);
  }
  const blob = await response.blob();
  return URL.createObjectURL(blob);
}
