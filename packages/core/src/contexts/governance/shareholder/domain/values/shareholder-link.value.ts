import { z } from "zod"
import { sameJson } from "@open-base/core/lib/utils"

type Props = Readonly<{
  shareholder_id: string
  expected_revision: number
  subject:
    | { type: "person"; person_id: string }
    | { type: "organization"; organization_id: string }
    | null
  evidence: "other" | "document" | "meeting" | "self_declared" | "call" | "corporate_number"
  evidence_note: string
  reason: string
}>

/**
 * 名簿の記載と社外の人物か組織との結び付けの版。記録の識別子は株主の識別子。人が本人のセッションで、確かめた根拠と
 * ともに残す。結び付けても名簿の記載の値は変えない。`subject` を null にする版は結び付けを外す。
 */
export class ShareholderLinkValue {
  private static readonly schema = z.strictObject({
    shareholder_id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    subject: z
      .discriminatedUnion("type", [
        z.strictObject({ type: z.literal("person"), person_id: z.uuid().lowercase() }),
        z.strictObject({
          type: z.literal("organization"),
          organization_id: z.uuid().lowercase(),
        }),
      ])
      .nullable(),
    /** 結び付けの根拠の種類。書類、面談、電話、本人の申告、法人番号、その他。 */
    evidence: z.enum(["document", "meeting", "call", "self_declared", "corporate_number", "other"]),
    /** 根拠の説明。確かめた書類の名前、確かめた日など。 */
    evidence_note: z.string().trim().min(1).max(500),
    reason: z.string().trim().min(1).max(1000),
  })

  readonly shareholder_id
  readonly expected_revision
  readonly subject
  readonly evidence
  readonly evidence_note
  readonly reason

  constructor(props: Props) {
    const value = ShareholderLinkValue.schema.parse(props)

    this.shareholder_id = value.shareholder_id
    this.expected_revision = value.expected_revision
    this.subject = value.subject
    this.evidence = value.evidence
    this.evidence_note = value.evidence_note
    this.reason = value.reason
    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 前の版と違う相手を指すか。結び付けの無い記載を外す版と、同じ相手へ結び直す版は変更にならない。 */
  changesSubject(previous: ShareholderLinkValue | null) {
    return !sameJson(previous?.subject ?? null, this.subject)
  }
}
