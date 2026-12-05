export async function apiFetch<T = unknown>(
  url: string,
  options: RequestInit = {},
  idToken: string | null,
  sessionId?: string | null
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (idToken) {
    headers.set('Authorization', `Bearer ${idToken}`);
  }
  if (sessionId) {
    headers.set('X-Nexora-Session', sessionId);
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, {
    ...options,
    headers,
  });

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload?.error || `Request failed with status ${res.status}`);
  }
  return payload as T;
}

export interface UploadedMediaResult {
  url: string;
  mimeType: string;
  size: number;
  originalName: string;
}

export async function uploadMediaFile(
  file: File | Blob,
  filename: string,
  idToken: string | null
): Promise<UploadedMediaResult> {
  const formData = new FormData();
  formData.append('file', file, filename);
  return apiFetch<UploadedMediaResult>('/api/uploads', {
    method: 'POST',
    body: formData,
  }, idToken);
}
