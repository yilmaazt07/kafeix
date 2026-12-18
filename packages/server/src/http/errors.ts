import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import type { ApiFailure } from '@kafeix/shared';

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

export const Errors = {
  badRequest: (message = 'İstek geçersiz.', details?: unknown) =>
    new ApiError(400, 'BAD_REQUEST', message, details),
  unauthorized: (message = 'Giriş yapmalısın.') => new ApiError(401, 'UNAUTHORIZED', message),
  forbidden: (message = 'Bu işlem için yetkin bulunmuyor.') =>
    new ApiError(403, 'FORBIDDEN', message),
  notFound: (message = 'Kayıt bulunamadı.') => new ApiError(404, 'NOT_FOUND', message),
  conflict: (message = 'Bu kayıt zaten mevcut.') => new ApiError(409, 'CONFLICT', message),
  tooMany: (message = 'Çok fazla deneme yaptın. Biraz sonra tekrar dene.') =>
    new ApiError(429, 'TOO_MANY_REQUESTS', message),
  internal: (message = 'İşlem şu anda tamamlanamadı. Lütfen tekrar dene.') =>
    new ApiError(500, 'INTERNAL_ERROR', message),
};

export function sendOk<T>(res: Response, data: T, status = 200): void {
  res.status(status).json({ ok: true, data });
}

export function sendError(res: Response, status: number, payload: ApiFailure['error']): void {
  res.status(status).json({ ok: false, error: payload } satisfies ApiFailure);
}

export function notFoundHandler(req: Request, res: Response): void {
  sendError(res, 404, { code: 'NOT_FOUND', message: 'Bu adres bulunamadı.' });
}

export function errorHandler(error: unknown, req: Request, res: Response, _next: NextFunction): void {
  if (res.headersSent) return;

  if (error instanceof ZodError) {
    sendError(res, 400, {
      code: 'VALIDATION_ERROR',
      message: 'Form alanlarını kontrol et.',
      details: error.flatten(),
    });
    return;
  }

  if (error instanceof ApiError) {
    sendError(res, error.status, {
      code: error.code,
      message: error.message,
      ...(error.details !== undefined ? { details: error.details } : {}),
    });
    return;
  }

  // Beklenmeyen hatalarda yalnızca güvenli özet loglanır; istek gövdesi/header'ı asla.
  console.error('[sunucu hatası]', req.method, req.path, error instanceof Error ? error.message : error);
  sendError(res, 500, { code: 'INTERNAL_ERROR', message: Errors.internal().message });
}

type AsyncHandler = (req: Request, res: Response, next: NextFunction) => Promise<unknown>;

export function asyncRoute(handler: AsyncHandler) {
  return (req: Request, res: Response, next: NextFunction): void => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}
