import { randomUUID } from 'node:crypto';
import type { Request } from 'express';
import { db } from '../db/client.js';
import { auditLogs } from '../db/schema.js';

export async function audit(
  req: Request,
  action: string,
  entity: string,
  entityId?: string,
  metadata?: Record<string, unknown>,
): Promise<void> {
  const businessId = req.auth?.businessId;
  if (!businessId) return;

  await db.insert(auditLogs).values({
    id: randomUUID(),
    businessId,
    actorUserId: req.auth?.userId ?? null,
    action,
    entity,
    entityId: entityId ?? null,
    metadata: metadata ?? null,
  });
}
