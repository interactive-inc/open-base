import { z } from "zod"
import { collectionRules } from "@open-base/core/app/collection/lib/collection-fields"

const limit = z.int().min(1).max(50).default(20)
export const inspectApp = z.discriminatedUnion("view", [
  z.strictObject({
    view: z.literal("catalog"),
    after: collectionRules.applicationId.optional(),
    limit,
  }),
  z.strictObject({
    view: z.literal("definition"),
    appId: collectionRules.applicationId,
    version: z.int().positive().optional(),
  }),
  z.strictObject({
    view: z.literal("history"),
    appId: collectionRules.applicationId,
    collectionId: collectionRules.appKey,
    recordId: collectionRules.referenceId,
    before: z.int().positive().optional(),
    limit,
  }),
])
