import { z } from "zod"
import { shareholderFieldsRules } from "@open-base/core/governance/shareholder/lib/shareholder-fields-rules"

export type ShareholderLinkCommand = Props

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

export class ShareholderLinkValue {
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

  /** 結び付けの根拠の種類。書類、面談、電話、本人の申告、法人番号、その他。 */
  static readonly SHAREHOLDER_LINK_EVIDENCE = [
    "document",
    "meeting",
    "call",
    "self_declared",
    "corporate_number",
    "other",
  ] as const

  /**
   * 名簿の記載と社外の人物か組織との結び付けの版。記録の識別子は株主の識別子。人が本人のセッションで、確かめた根拠と
   * ともに残す。結び付けても名簿の記載の値は変えない。`subject` を null にする版は結び付けを外す。
   */
  static readonly schema = z.strictObject({
    shareholder_id: shareholderFieldsRules.id,
    expected_revision: shareholderFieldsRules.revision,
    subject: z
      .discriminatedUnion("type", [
        z.strictObject({ type: z.literal("person"), person_id: shareholderFieldsRules.id }),
        z.strictObject({
          type: z.literal("organization"),
          organization_id: shareholderFieldsRules.id,
        }),
      ])
      .nullable(),
    evidence: z.enum(ShareholderLinkValue.SHAREHOLDER_LINK_EVIDENCE),
    /** 根拠の説明。確かめた書類の名前、確かめた日など。 */
    evidence_note: shareholderFieldsRules.text(500),
    reason: shareholderFieldsRules.text(1000),
  })
}
