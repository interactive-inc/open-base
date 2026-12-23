import { z } from "zod"

const id = z.uuid().lowercase()

const instant = z.iso.datetime({ offset: true })

const text = (max: number) => z.string().trim().min(1).max(max)

/** 報告か通知を送った記録。内容は添付の識別子とハッシュか、送った本文のハッシュで指す。 */
export const incidentReportInputSchema = z.strictObject({
  id,
  expected_revision: z.literal(0),
  incident_id: id,
  kind: z.enum([
    "preliminary_report",
    "final_report",
    "gdpr_notification",
    "person_notice",
    "other",
  ]),
  /** 送った相手と宛先の説明。 */
  recipient: z.strictObject({
    type: z.enum(["regulator", "affected_people", "other"]),
    description: text(500).nullable(),
  }),
  sent_at: instant,
  content: z.discriminatedUnion("type", [
    z.strictObject({
      type: z.literal("attachment"),
      attachment_id: id,
      sha256: z.string().regex(/^[0-9a-f]{64}$/u),
    }),
    z.strictObject({ type: z.literal("text_hash"), sha256: z.string().regex(/^[0-9a-f]{64}$/u) }),
  ]),
  note: text(1000).nullable(),
  corrects_id: id.nullable(),
})
