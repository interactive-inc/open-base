import { z } from "zod"

const labelsSchema = z
  .array(z.string().trim().min(1).max(100))
  .max(64)
  .refine((values) => new Set(values).size === values.length)
  .transform((values) => values.toSorted())
  .readonly()
  .nullable()

const scopeSchema = z.union([z.literal("*"), z.uuid().lowercase()])

/** 開示条件を公開する依頼。公開する人は本人確認の結果から決めるので受け取らない。 */
export const auditDisclosureInputSchema = z.strictObject({
  scope: scopeSchema,
  commandId: z.uuid().lowercase(),
  expectedRevision: z.number().int().nonnegative(),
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
})
