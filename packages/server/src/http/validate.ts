import type { NextFunction, Request, Response } from 'express';
import type { z } from 'zod';
import { Errors } from './errors.js';

type Schema = z.ZodTypeAny;

function parse(source: unknown, schema: Schema, next: NextFunction, assign: (value: unknown) => void) {
  const result = schema.safeParse(source);
  if (!result.success) {
    next(Errors.badRequest('Form alanlarını kontrol et.', result.error.flatten()));
    return;
  }
  assign(result.data);
  next();
}

export function validateBody(schema: Schema) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    parse(req.body, schema, next, (value) => {
      req.body = value;
    });
  };
}

export function validateQuery(schema: Schema) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    parse(req.query, schema, next, (value) => {
      Object.defineProperty(req, 'query', { value, writable: true, configurable: true });
    });
  };
}
