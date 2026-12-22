import { privacyActionRules } from "@open-base/core/compliance/privacy/lib/privacy-action-rules"
import { z } from "zod"

const id = z.uuid().lowercase()

/** 開示の書き出しの依頼。書き出した記録の識別子と版だけを残し、中身は写さない。 */
export const privacyDisclosureCommandSchema = z.strictObject({
  id,
  request_id: id,
  sources: z
    .array(z.enum(privacyActionRules.PRIVACY_DISCLOSURE_SOURCES))
    .min(1)
    .max(privacyActionRules.PRIVACY_DISCLOSURE_SOURCES.length)
    .refine((sources) => new Set(sources).size === sources.length, "duplicate"),
})
