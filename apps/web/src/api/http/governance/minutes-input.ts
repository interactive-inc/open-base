import { z } from "zod"

const idSchema = z.uuid().lowercase()

const revisionSchema = z.number().int().min(0).max(2147483646)

const sha256Schema = z.string().regex(/^[0-9a-f]{64}$/u)

/** Systemの添付の識別子と、内容のハッシュ。保存のときに、記録する人が預けた添付として確かめて紐付ける。 */
const attachmentSchema = z.strictObject({ attachment_id: idSchema, sha256: sha256Schema })

const text = (max: number) => z.string().trim().min(1).max(max)

/**
 * 議事録の版。記録の識別子は会議の識別子。下書きを重ねて、最後の下書きと同じ内容の確定の版を足す。確定した版は変えず、
 * 訂正は理由を付けた下書きから始める。取締役会の議事録は、出席した取締役と監査役の全員について、確定する下書きの版に
 * 検証の済んだ署名の記録がそろうまで確定できない。記載事項が法令に足りるかは判定しない。
 */
export const minutesInputSchema = z.strictObject({
  /** 記録の識別子は会議の識別子。 */
  meeting_id: idSchema,
  expected_revision: revisionSchema,
  /** 議事録の状態。下書きと確定。確定した版は変えず、訂正は理由を付けた新しい版にする。 */
  status: z.enum(["draft", "confirmed"]),
  /** 議事録を作る形。書面と電磁的記録。 */
  form: z.enum(["paper", "electronic"]),
  /** 議事の経過の要領とその結果。 */
  proceedings: text(20000),
  /** 法令の規定により述べられた意見か発言の概要。 */
  statements: text(20000).nullable(),
  /**
   * 議事録の作成に係る職務を行った取締役の出席者の識別子（株主総会は施行規則72条3項6号）。監査役会の議事録の記載事項
   * （109条3項）には無いので、監査役会では持たない。
   */
  author_attendee_id: idSchema.nullable(),
  /** 招集の経緯など、その他に議事録に残す事項。 */
  notes: text(5000).nullable(),
  /** 議事録の原本。Systemの添付の識別子とハッシュ。 */
  original: attachmentSchema.nullable(),
  /** 確定した版を訂正する理由。訂正の版とその下書きだけが持つ。 */
  correction_reason: text(1000).nullable(),
})
