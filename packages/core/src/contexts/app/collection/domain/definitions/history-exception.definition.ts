import { z } from "zod"
import {
  appKey,
  referenceId,
} from "@open-base/core/app/collection/domain/definitions/collection.definition"

const common = { appId: appKey, exceptionId: z.uuid(), reason: z.string().trim().min(1).max(500) }
export const historyException = z.discriminatedUnion("action", [
  z.strictObject({
    ...common,
    action: z.literal("issue"),
    recipient: z.uuid(),
    incident: referenceId,
    collectionId: appKey,
    recordId: referenceId,
    recordSequence: z.int().positive(),
    expiresAt: z.int().positive(),
  }),
  z.strictObject({ ...common, action: z.enum(["read", "revoke", "review"]) }),
])
export type HistoryExceptionCommand = z.infer<typeof historyException>
