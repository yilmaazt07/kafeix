import { eq } from 'drizzle-orm';
import type { SessionUser } from '@kafeix/shared';
import { db } from '../db/client.js';
import { businesses, users } from '../db/schema.js';
import type { AuthContext } from '../http/auth.js';
import { Errors } from '../http/errors.js';

export async function getSessionUser(auth: AuthContext): Promise<SessionUser> {
  const [user] = await db.select().from(users).where(eq(users.id, auth.userId)).limit(1);
  if (!user) throw Errors.unauthorized();

  if (!auth.businessId) {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      businessId: '',
      businessName: '',
      role: auth.role,
      currency: 'TRY',
      timezone: 'Europe/Istanbul',
      isPlatformAdmin: auth.isPlatformAdmin,
      onboardingCompleted: user.onboardingCompleted,
    };
  }

  const [business] = await db
    .select()
    .from(businesses)
    .where(eq(businesses.id, auth.businessId))
    .limit(1);
  if (!business) throw Errors.forbidden('İşletme bulunamadı.');

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    businessId: business.id,
    businessName: business.name,
    role: auth.role,
    currency: business.currency,
    timezone: business.timezone,
    isPlatformAdmin: auth.isPlatformAdmin,
    onboardingCompleted: user.onboardingCompleted,
  };
}
