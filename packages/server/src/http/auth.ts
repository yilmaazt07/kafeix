import jwt from 'jsonwebtoken';
import { and, eq } from 'drizzle-orm';
import type { NextFunction, Request, Response } from 'express';
import type { BusinessRole } from '@kafeix/shared';
import { config } from '../config.js';
import { db } from '../db/client.js';
import { memberships, users } from '../db/schema.js';
import { asyncRoute, Errors } from './errors.js';

export interface AuthContext {
  userId: string;
  businessId?: string;
  role: BusinessRole | 'platform_admin';
  isPlatformAdmin: boolean;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

export function signSession(userId: string): string {
  return jwt.sign({ sub: userId }, config.jwtSecret, {
    expiresIn: `${config.sessionHours}h`,
  });
}

export function setSessionCookie(res: Response, userId: string): void {
  res.cookie(config.cookieName, signSession(userId), {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    path: '/',
    maxAge: config.sessionHours * 60 * 60 * 1000,
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(config.cookieName, { path: '/' });
}

function readToken(req: Request): string | undefined {
  const fromCookie = req.cookies?.[config.cookieName];
  if (typeof fromCookie === 'string' && fromCookie.length > 0) return fromCookie;

  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) return header.slice(7).trim();
  return undefined;
}

export async function buildAuthForUser(
  userId: string,
  isPlatformAdmin: boolean,
  requestedId?: string,
): Promise<AuthContext> {
  const memberRows = await db
    .select({ businessId: memberships.businessId, role: memberships.role })
    .from(memberships)
    .where(and(eq(memberships.userId, userId), eq(memberships.isActive, true)));

  if (isPlatformAdmin) {
    return {
      userId,
      businessId: requestedId ?? memberRows[0]?.businessId,
      role: 'platform_admin',
      isPlatformAdmin: true,
    };
  }

  const selected = requestedId
    ? memberRows.find((row) => row.businessId === requestedId)
    : memberRows[0];

  return {
    userId,
    businessId: selected?.businessId,
    role: selected?.role ?? 'staff',
    isPlatformAdmin: false,
  };
}

export async function loadAuth(req: Request): Promise<AuthContext | null> {
  const token = readToken(req);
  if (!token) return null;

  let subject: string;
  try {
    const payload = jwt.verify(token, config.jwtSecret) as { sub?: string };
    if (!payload.sub) return null;
    subject = payload.sub;
  } catch {
    return null;
  }

  const [user] = await db
    .select()
    .from(users)
    .where(and(eq(users.id, subject), eq(users.isActive, true)))
    .limit(1);
  if (!user) return null;

  const requestedId =
    typeof req.headers['x-business-id'] === 'string' ? req.headers['x-business-id'] : undefined;
  return buildAuthForUser(user.id, user.isPlatformAdmin, requestedId);
}

export const requireAuth = asyncRoute(async (req: Request, _res: Response, next: NextFunction) => {
  const auth = await loadAuth(req);
  if (!auth) throw Errors.unauthorized();
  req.auth = auth;
  next();
});

export function requireBusiness(req: Request): string {
  if (!req.auth) throw Errors.unauthorized();
  if (!req.auth.businessId) throw Errors.forbidden('Bu hesaba bağlı bir işletme bulunamadı.');
  return req.auth.businessId;
}

export function requireRole(...allowed: BusinessRole[]) {
  return asyncRoute(async (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) throw Errors.unauthorized();
    if (req.auth.isPlatformAdmin) {
      next();
      return;
    }
    if (!allowed.includes(req.auth.role as BusinessRole)) throw Errors.forbidden();
    next();
  });
}

/** Sahip veya yönetici; yönetici sahip yetkilerini kullanır. Personel/mutfak erişemez. */
export const requireManager = requireRole('owner', 'manager');
