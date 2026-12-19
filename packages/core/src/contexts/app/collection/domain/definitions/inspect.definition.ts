import { z } from "zod"
import {
  appKey,
  applicationId,
  referenceId,
} from "@open-base/core/app/collection/domain/definitions/collection.definition"

const limit = z.int().min(1).max(50).default(20)
export const inspectApp = z.discriminatedUnion("view", [
  z.strictObject({ view: z.literal("catalog"), after: applicationId.optional(), limit }),
  z.strictObject({
    view: z.literal("definition"),
    appId: applicationId,
    version: z.int().positive().optional(),
  }),
  z.strictObject({
    view: z.literal("history"),
    appId: applicationId,
    collectionId: appKey,
    recordId: referenceId,
    before: z.int().positive().optional(),
    limit,
  }),
])
