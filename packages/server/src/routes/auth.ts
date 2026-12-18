import { randomBytes, randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import express from 'express';
import rateLimit from 'express-rate-limit';
import { loginSchema, registerSchema } from '@kafeix/shared';
import { db } from '../db/client.js';
import { businesses, memberships, settings, users } from '../db/schema.js';
import {
  buildAuthForUser,
  clearSessionCookie,
  requireAuth,
  setSessionCookie,
} from '../http/auth.js';
import { asyncRoute, Errors, sendOk } from '../http/errors.js';
import { validateBody } from '../http/validate.js';
import { getSessionUser } from '../services/session.js';

export const authRoutes = express.Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    ok: false,
    error: { code: 'TOO_MANY_REQUESTS', message: 'Çok fazla deneme yaptın. Biraz sonra tekrar dene.' },
  },
});

function slugify(value: string): string {
  const map: Record<string, string> = {
    ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u',
    â: 'a', î: 'i', û: 'u',
  };
  return value
    .toLocaleLowerCase('tr-TR')
    .split('')
    .map((char) => map[char] ?? char)
    .join('')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

async function uniqueSlug(base: string): Promise<string> {
  const seed = base || 'isletme';
  let candidate = seed;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const [taken] = await db
      .select({ id: businesses.id })
      .from(businesses)
      .where(eq(businesses.slug, candidate))
      .limit(1);
    if (!taken) return candidate;
    candidate = `${seed.slice(0, 50)}-${randomBytes(2).toString('hex')}`;
  }
  return `${seed.slice(0, 45)}-${randomUUID().slice(0, 8)}`;
}

authRoutes.post(
  '/register',
  validateBody(registerSchema),
  asyncRoute(async (req, res) => {
    const data = req.body as ReturnType<typeof registerSchema.parse>;
    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, data.email))
      .limit(1);
    if (existing) throw Errors.conflict('Bu e-posta zaten kayıtlı.');

    const userId = randomUUID();
    const businessId = randomUUID();
    const passwordHash = await bcrypt.hash(data.password, 12);
    const slug = await uniqueSlug(data.slug ?? slugify(data.businessName));

    await db.transaction(async (tx) => {
      await tx.insert(users).values({
        id: userId,
        email: data.email,
        name: data.name,
        passwordHash,
      });
      await tx.insert(businesses).values({
        id: businessId,
        name: data.businessName,
        slug,
      });
      await tx.insert(memberships).values({
        id: randomUUID(),
        businessId,
        userId,
        role: 'owner',
      });
      await tx.insert(settings).values({ businessId });
    });

    setSessionCookie(res, userId);
    const auth = await buildAuthForUser(userId, false);
    sendOk(res, await getSessionUser(auth), 201);
  }),
);

authRoutes.post(
  '/login',
  loginLimiter,
  validateBody(loginSchema),
  asyncRoute(async (req, res) => {
    const data = req.body as ReturnType<typeof loginSchema.parse>;
    const [user] = await db.select().from(users).where(eq(users.email, data.email)).limit(1);
    if (!user || !user.isActive || !(await bcrypt.compare(data.password, user.passwordHash))) {
      throw Errors.unauthorized('E-posta veya şifre hatalı.');
    }

    setSessionCookie(res, user.id);
    const auth = await buildAuthForUser(user.id, user.isPlatformAdmin);
    sendOk(res, await getSessionUser(auth));
  }),
);

authRoutes.post('/logout', (_req, res) => {
  clearSessionCookie(res);
  sendOk(res, { signedOut: true });
});

authRoutes.get(
  '/me',
  requireAuth,
  asyncRoute(async (req, res) => {
    if (!req.auth) throw Errors.unauthorized();
    sendOk(res, await getSessionUser(req.auth));
  }),
);

authRoutes.patch(
  '/onboarding',
  requireAuth,
  asyncRoute(async (req, res) => {
    if (!req.auth) throw Errors.unauthorized();
    await db
      .update(users)
      .set({ onboardingCompleted: true })
      .where(eq(users.id, req.auth.userId));
    sendOk(res, { onboardingCompleted: true });
  }),
);
