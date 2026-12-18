import type { ApiResponse } from '@kafeix/shared';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

interface RequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
}

export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { body, headers, ...rest } = options;

  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, {
      ...rest,
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Sunucuya ulaşılamadı. Bağlantını kontrol et.');
  }

  let payload: ApiResponse<T>;
  try {
    payload = (await response.json()) as ApiResponse<T>;
  } catch {
    throw new ApiError(response.status, 'BAD_RESPONSE', 'Sunucudan beklenmeyen bir yanıt geldi.');
  }

  if (!payload.ok) {
    throw new ApiError(response.status, payload.error.code, payload.error.message, payload.error.details);
  }
  return payload.data;
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return 'İşlem tamamlanamadı. Tekrar dene.';
}
