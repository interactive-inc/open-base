import { privacyActionRules } from "@open-base/core/compliance/privacy/lib/privacy-action-rules"
import { z } from "zod"

const id = z.uuid().lowercase()

export const privacyActionCommandSchema = z.strictObject({
  id,
  expected_revision: z.literal(0),
  request_id: id,
  action: z.discriminatedUnion("kind", [
    privacyActionRules.privacyCorrectionActionSchema,
    privacyActionRules.privacySuspensionActionSchema,
  ]),
})
