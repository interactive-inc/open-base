import { z } from "zod"
import {
  appKey,
  applicationId,
  referenceId,
} from "@open-base/core/app/collection/domain/definitions/collection.definition"

export const appSearch = z.strictObject({
  appId: applicationId,
  collectionId: appKey,
  standard: z
    .strictObject({
      orderByName: z.enum(["asc", "desc"]).optional(),
      name: z.string().trim().min(1).max(200).optional(),
      status: z.enum(["active", "inactive"]).optional(),
    })
    .optional(),
  references: z
    .array(
      z.strictObject({
        field: appKey,
        display: appKey,
        contains: z.string().min(1).max(200).optional(),
        order: z.enum(["asc", "desc"]).optional(),
      }),
    )
    .min(1)
    .max(4)
    .optional(),
  occupancy: z
    .strictObject({ collectionId: appKey, field: appKey, occupied: z.boolean().optional() })
    .optional(),
  recordId: referenceId.optional(),
  state: z.enum(["active", "closed", "void"]).default("active"),
  filters: z
    .array(
      z.strictObject({
        field: appKey,
        operator: z.enum(["eq", "contains", "gte", "lte", "missing", "cleared"]),
        value: z.union([z.string().max(4000), z.number(), z.boolean()]).optional(),
      }),
    )
    .max(8)
    .default([]),
  sort: z.strictObject({ field: appKey, direction: z.enum(["asc", "desc"]) }).optional(),
  limit: z.int().min(1).max(100).default(50),
  offset: z.int().min(0).max(100000).default(0),
})
