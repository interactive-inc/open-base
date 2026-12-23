import { whistleblowingFieldsRules } from "@open-base/core/compliance/whistleblowing/lib/whistleblowing-fields-rules"
import { z } from "zod"

/** 通報と相談の受け付け。送った人のアカウント、主体、セッション、IPアドレスは受け取らない。 */
export const whistleblowingSubmissionInputSchema = z.strictObject({
  kind: z.enum([
    "public_interest",
    "power_harassment",
    "sexual_harassment",
    "maternity_harassment",
    "customer_harassment",
    "other",
  ]),
  identity: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("anonymous") }),
    z.strictObject({
      type: z.literal("named"),
      name: whistleblowingFieldsRules.asGiven(200),
      contact: whistleblowingFieldsRules.asGiven(500),
    }),
  ]),
  relationship: z
    .enum(["employee", "former_employee", "officer", "freelancer", "former_freelancer", "other"])
    .nullable(),
  subject: whistleblowingFieldsRules.text(200),
  body: whistleblowingFieldsRules.asGiven(10000),
  personnel_action_ids: whistleblowingFieldsRules.distinct(whistleblowingFieldsRules.id, 10),
  /** 要配慮個人情報を含めて送ることへの通報者の同意。 */
  sensitive_information_consent: z.boolean(),
})

/** 担当者が足す通報の一つの版。識別子は通報の識別子で、終了のときだけ終えた事情を送る。 */
export const whistleblowingReportRevisionInputSchema = z
  .strictObject({
    id: whistleblowingFieldsRules.id,
    expected_revision: whistleblowingFieldsRules.revision,
    status: z.enum(["investigating", "closed"]),
    outcome: z.enum(["corrected", "no_violation_found", "not_investigated", "other"]).nullable(),
    reason: whistleblowingFieldsRules.text(3000),
  })
  .refine((value) => (value.status === "closed") === (value.outcome !== null), {
    message: "outcome only when closed",
    path: ["outcome"],
  })

/** 担当者の記録の一件。訂正は同じ通報の同じ種類の記録を `corrects_id` で指す。 */
export const whistleblowingEntryInputSchema = z.strictObject({
  id: whistleblowingFieldsRules.id,
  expected_revision: z.literal(0),
  report_id: whistleblowingFieldsRules.id,
  kind: z.enum(["investigation", "corrective_measure", "reporter_notice"]),
  occurred_on: whistleblowingFieldsRules.date,
  body: whistleblowingFieldsRules.asGiven(10000),
  corrects_id: whistleblowingFieldsRules.id.nullable(),
})

/** 通報ごとに担当者を外す記録の一つの版。 */
export const whistleblowingExclusionInputSchema = z.strictObject({
  id: whistleblowingFieldsRules.id,
  expected_revision: whistleblowingFieldsRules.revision,
  report_id: whistleblowingFieldsRules.id,
  employee_id: whistleblowingFieldsRules.id,
  basis: z.enum(["self_declared", "recorded"]),
  status: z.enum(["excluded", "lifted"]),
  reason: whistleblowingFieldsRules.text(1000),
})

/** 窓口と担当者を周知した記録の一つの版。二つ目からの版は理由を持つ。 */
export const whistleblowingNoticeInputSchema = z
  .strictObject({
    id: whistleblowingFieldsRules.id,
    expected_revision: whistleblowingFieldsRules.revision,
    informed_on: whistleblowingFieldsRules.date,
    method: z.enum(["posting", "email", "meeting", "training", "regulation", "other"]),
    audience: whistleblowingFieldsRules.text(500),
    summary: whistleblowingFieldsRules.text(3000),
    content: z
      .discriminatedUnion("type", [
        z.strictObject({
          type: z.literal("attachment"),
          attachment_id: whistleblowingFieldsRules.id,
          sha256: whistleblowingFieldsRules.sha256,
        }),
        z.strictObject({ type: z.literal("text_hash"), sha256: whistleblowingFieldsRules.sha256 }),
      ])
      .nullable(),
    status: z.enum(["recorded", "voided"]),
    reason: whistleblowingFieldsRules.text(1000).nullable(),
  })
  .refine((value) => value.expected_revision === 0 || value.reason !== null, {
    message: "reason required",
    path: ["reason"],
  })
