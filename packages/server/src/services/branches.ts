import { and, eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { branches } from '../db/schema.js';
import { Errors } from '../http/errors.js';

/** Şube filtresinin yalnızca aynı işletmeye ait bir şubeyi işaret ettiğini doğrular. */
export async function assertBranchAccess(businessId: string, branchId?: string | null): Promise<void> {
  if (!branchId) return;
  const [branch] = await db
    .select({ id: branches.id })
    .from(branches)
    .where(and(eq(branches.id, branchId), eq(branches.businessId, businessId)))
    .limit(1);
  if (!branch) throw Errors.badRequest('Şube bulunamadı.');
}
