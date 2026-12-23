import { incidentFields } from "@open-base/core/compliance/incident/lib/incident-fields"
import { reportingInputRules } from "@open-base/core/compliance/incident/lib/reporting-input-rules"
import { z } from "zod"

/** 前後の空白を含めて受け取ったまま残す文字列。空白だけの値は受け付けない。 */
const asGiven = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine((value) => value.trim().length > 0, "blank")

/** 事故の一つの版。題名と概要には個人データを書かず、影響を受けた記録は参照で送る。 */
export const incidentInputSchema = z.strictObject({
  id: incidentFields.id,
  expected_revision: incidentFields.revision,
  title: incidentFields.text(200),
  summary: incidentFields.text(3000),
  kind: z.enum(["leak", "loss", "damage", "unauthorized_access", "mis_sending", "other"]),
  discovered_at: incidentFields.instant,
  discoverer: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("principal"), principal_id: incidentFields.id }),
    z.strictObject({ type: z.literal("text"), description: asGiven(500) }),
  ]),
  /** 期限を知らせる担当者の従業員。未定なら null。 */
  assignee_employee_id: incidentFields.id.nullable(),
  /** 持ち主の種類（`external/person` のような分類とcontextの名前）、識別子、版。 */
  affected_records: incidentFields.distinct(
    z.strictObject({
      owner: z.string().regex(/^[a-z][a-z0-9-]{0,49}(?:\/[a-z][a-z0-9-]{0,49})?$/u, "owner kind"),
      id: z.string().min(1).max(200).regex(/^\S+$/u, "no whitespace"),
      revision: z.number().int().positive().max(2147483647),
    }),
    200,
  ),
  affected_people: z
    .strictObject({
      estimate: z.number().int().min(0).max(1_000_000_000),
      basis: incidentFields.text(1000),
    })
    .nullable(),
  categories: reportingInputRules.incidentCategoriesSchema,
  status: z.enum(["open", "closed"]),
  reason: incidentFields.text(3000),
})

/** 経過の一件。訂正は同じ事故の同じ種類の記録を `corrects_id` で指す。 */
export const incidentEntryInputSchema = z.strictObject({
  id: incidentFields.id,
  expected_revision: z.literal(0),
  incident_id: incidentFields.id,
  kind: z.enum(["investigation", "containment", "recovery", "prevention"]),
  occurred_at: incidentFields.instant,
  body: incidentFields.text(5000),
  evidence: incidentFields.evidence,
  corrects_id: incidentFields.id.nullable(),
})

/** 報告の要否の判定の一つの版。 */
export const incidentJudgmentInputSchema = z.strictObject({
  incident_id: incidentFields.id,
  expected_revision: incidentFields.revision,
  /** 判定に使った事故の版。 */
  incident_revision: z.number().int().positive().max(2147483647),
  result: z.enum(["reportable", "not_reportable"]),
  judged_at: incidentFields.instant,
  facts: incidentFields.text(5000),
  evidence: incidentFields.evidence,
  /** 判定を変える理由。最初の版は null。 */
  reason: incidentFields.text(3000).nullable(),
})

/** 報告か通知を送った記録。内容は添付の識別子とハッシュか、送った本文のハッシュで指す。 */
export const incidentReportInputSchema = z.strictObject({
  id: incidentFields.id,
  expected_revision: z.literal(0),
  incident_id: incidentFields.id,
  kind: z.enum(reportingInputRules.INCIDENT_REPORT_KINDS),
  /** 送った相手と宛先の説明。 */
  recipient: z.strictObject({
    type: z.enum(["regulator", "affected_people", "other"]),
    description: incidentFields.text(500).nullable(),
  }),
  sent_at: incidentFields.instant,
  content: z.discriminatedUnion("type", [
    z.strictObject({
      type: z.literal("attachment"),
      attachment_id: incidentFields.id,
      sha256: z.string().regex(/^[0-9a-f]{64}$/u),
    }),
    z.strictObject({ type: z.literal("text_hash"), sha256: z.string().regex(/^[0-9a-f]{64}$/u) }),
  ]),
  note: incidentFields.text(1000).nullable(),
  corrects_id: incidentFields.id.nullable(),
})
