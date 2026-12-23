import { z } from "zod"

/** 応答で返す添付の保全。解除していなければ release を null にする。 */
export const attachmentPreservationSchema = z.strictObject({
  id: z.uuid().lowercase(),
  attachmentId: z.string().min(1).max(64),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  kind: z.enum(["hold", "retention"]),
  retainUntil: z.iso.datetime().nullable(),
  reason: z.string().trim().min(1).max(1000),
  actorAccountId: z.string().min(1).max(255),
  createdAt: z.iso.datetime(),
  auditEventId: z.uuid().lowercase(),
  revision: z.union([z.literal(1), z.literal(2)]),
  release: z
    .strictObject({
      operationId: z.uuid().lowercase(),
      reason: z.string().trim().min(1).max(1000),
      actorAccountId: z.string().min(1).max(255),
      at: z.iso.datetime(),
      auditEventId: z.uuid().lowercase(),
    })
    .nullable(),
})
