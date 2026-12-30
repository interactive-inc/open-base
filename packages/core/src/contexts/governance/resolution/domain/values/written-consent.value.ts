import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: 0
  written_resolution_id: string
  proposal_revision: number
  target_id: string
  kind: "consent" | "objection"
  declared_at: string
  form: "paper" | "electronic"
  document: { attachment_id: string; sha256: string } | null
  note: string | null
}>

/**
 * 決議の省略への意思表示の記録。対象者ごとの同意か、監査役の異議を、届いた日時、書面か電磁的記録か、その書面の添付とともに
 * 残す。追記だけで、一人に一つ。最後の同意が届いた日時を決議の日時とし、一人でも同意していなければ決議にしない。
 */
export class WrittenConsentValue {
  /** Systemの添付の識別子と、内容のハッシュ。保存のときに、記録する人が預けた添付として確かめて紐付ける。 */
  private static readonly attachmentSchema = z.strictObject({
    attachment_id: z.uuid().lowercase(),
    sha256: z.string().regex(/^[0-9a-f]{64}$/u),
  })

  private static readonly schema = z.strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.literal(0),
    written_resolution_id: z.uuid().lowercase(),
    /** 同意した提案の版。 */
    proposal_revision: z.number().int().min(1).max(2147483647),
    /** 対象者か監査役の識別子。 */
    target_id: z.uuid().lowercase(),
    /** 意思表示の種類。対象者の同意と、監査役の異議。 */
    kind: z.enum(["consent", "objection"]),
    /** 意思表示が届いた日時。 */
    declared_at: z.iso
      .datetime({ offset: true })
      .refine((value) => value >= "1900-01-01", "date out of range"),
    form: z.enum(["paper", "electronic"]),
    document: WrittenConsentValue.attachmentSchema.nullable(),
    note: z.string().trim().min(1).max(1000).nullable(),
  })

  readonly id
  readonly expected_revision
  readonly written_resolution_id
  readonly proposal_revision
  readonly target_id
  readonly kind
  readonly declared_at
  readonly form
  readonly document
  readonly note

  constructor(props: Props) {
    const value = WrittenConsentValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.written_resolution_id = value.written_resolution_id
    this.proposal_revision = value.proposal_revision
    this.target_id = value.target_id
    this.kind = value.kind
    this.declared_at = value.declared_at
    this.form = value.form
    this.document = value.document
    this.note = value.note
    Object.freeze(this)
  }
}
