import { z } from "zod"

const labelsSchema = z
  .array(z.string().trim().min(1).max(100))
  .max(64)
  .refine((values) => new Set(values).size === values.length)
  .transform((values) => values.toSorted())
  .readonly()
  .nullable()

/** 公開した開示条件の版。返す項目の順番もこの宣言に従う。 */
export const auditDisclosurePolicySchema = z.strictObject({
  scope: z.union([z.literal("*"), z.uuid().lowercase()]),
  commandId: z.uuid().lowercase(),
  enabled: z.boolean(),
  allowedFields: z
    .array(
      z.enum([
        "actor_account_id",
        "target_id",
        "reason_code",
        "authorization_json",
        "before_json",
        "after_json",
        "metadata_json",
      ]),
    )
    .max(7)
    .refine((values) => new Set(values).size === values.length)
    .transform((values) => values.toSorted())
    .readonly(),
  allowedTargetTypes: labelsSchema,
  allowedPurposes: labelsSchema,
  expiresAt: z.iso
    .datetime()
    .transform((value) => new Date(value).toISOString())
    .nullable(),
  reason: z.string().trim().min(1).max(1000),
  actorAccountId: z.uuid().lowercase(),
  revision: z.number().int().positive(),
  recordedAt: z.iso.datetime(),
  auditEventId: z.uuid().lowercase(),
})
