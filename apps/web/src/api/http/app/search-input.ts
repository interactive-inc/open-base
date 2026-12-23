import { appKeySchema } from "@/api/http/app/app-key.schema"
import { applicationIdSchema } from "@/api/http/app/application-id.schema"
import { recordIdSchema } from "@/api/http/app/record-id.schema"
import { z } from "zod"

/** 公開中のアプリの記録を探す条件。省いた条件は、ここで既定の値に決める。 */
export const searchInputSchema = z.strictObject({
  appId: applicationIdSchema,
  collectionId: appKeySchema,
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
        field: appKeySchema,
        display: appKeySchema,
        contains: z.string().min(1).max(200).optional(),
        order: z.enum(["asc", "desc"]).optional(),
      }),
    )
    .min(1)
    .max(4)
    .optional(),
  occupancy: z
    .strictObject({
      collectionId: appKeySchema,
      field: appKeySchema,
      occupied: z.boolean().optional(),
    })
    .optional(),
  recordId: recordIdSchema.optional(),
  state: z.enum(["active", "closed", "void"]).default("active"),
  filters: z
    .array(
      z.strictObject({
        field: appKeySchema,
        operator: z.enum(["eq", "contains", "gte", "lte", "missing", "cleared"]),
        value: z.union([z.string().max(4000), z.number(), z.boolean()]).optional(),
      }),
    )
    .max(8)
    .default([]),
  sort: z.strictObject({ field: appKeySchema, direction: z.enum(["asc", "desc"]) }).optional(),
  limit: z.int().min(1).max(100).default(50),
  offset: z.int().min(0).max(100000).default(0),
})
