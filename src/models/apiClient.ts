import { handleAdminApi } from './firebaseAdminService';
import { ApiError } from './firebaseHelpers';
import { handleStudentApi } from './firebaseStudentService';
import { loadMediaBlob } from './localMediaStore';
import { loadOfflineSnapshot, saveOfflineSnapshot } from './offlineSyncModel';

export { ApiError };

let memoryAuthToken: string | null = null;

export function setAuthToken(token: string | null): void {
  memoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return memoryAuthToken;
}

export async function apiRequest<T>(
  url: string,
  options: RequestInit & { cacheKey?: string } = {}
): Promise<T> {
  const { cacheKey, method = 'GET', body } = options;
  const parsed = new URL(url, 'https://sora.local');
  const pathname = parsed.pathname;

  try {
    const result = pathname.startsWith('/api/admin')
      ? await handleAdminApi(pathname, parsed.searchParams, method, body)
      : await handleStudentApi(pathname, parsed.searchParams, method, body);

    if (cacheKey && method.toUpperCase() === 'GET') {
      saveOfflineSnapshot(cacheKey, result);
    }
    return result as T;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (cacheKey && method.toUpperCase() === 'GET') {
      const cached = loadOfflineSnapshot<T>(cacheKey);
      if (cached) return cached;
    }
    throw err;
  }
}

export async function downloadAuthenticatedFile(apiPath: string, fallbackFilename: string): Promise<void> {
  const match = apiPath.match(/\/api\/(documents|videos)\/(\d+)/);
  if (!match) throw new ApiError('Fichier introuvable.', 404);
  const key = match[1] === 'videos' ? `video:${match[2]}` : `doc:${match[2]}`;
  const blob = await loadMediaBlob(key);
  if (!blob) {
    throw new ApiError('Ce fichier local n’est pas disponible sur cet appareil.', 404);
  }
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
  _options?: { inline?: boolean }
): Promise<string> {
  const key = resourceType === 'video' ? `video:${resourceId}` : `doc:${resourceId}`;
  const blob = await loadMediaBlob(key);
  if (!blob) {
    throw new ApiError('Aperçu local indisponible sur cet appareil.', 404);
  }
  return URL.createObjectURL(blob);
}
