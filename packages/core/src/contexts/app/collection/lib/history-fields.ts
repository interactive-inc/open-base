import { z } from "zod"
import { collectionRules } from "@open-base/core/app/collection/lib/collection-fields"

export type HistoryExceptionCommand = z.infer<typeof historyException>

const common = {
  appId: collectionRules.appKey,
  exceptionId: z.uuid(),
  reason: z.string().trim().min(1).max(500),
}

const historyException = z.discriminatedUnion("action", [
  z.strictObject({
    ...common,
    action: z.literal("issue"),
    recipient: z.uuid(),
    incident: collectionRules.referenceId,
    collectionId: collectionRules.appKey,
    recordId: collectionRules.referenceId,
    recordSequence: z.int().positive(),
    expiresAt: z.int().positive(),
  }),
  z.strictObject({
    ...common,
    action: z.enum(["read", "revoke", "review"]),
  }),
])

export const historyFields = Object.freeze({ historyException })
