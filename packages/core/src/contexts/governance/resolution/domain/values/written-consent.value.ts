import { z } from "zod"
import { resolutionFieldsRules } from "@open-base/core/governance/resolution/lib/resolution-fields-rules"
import { MinutesChangeValue } from "@open-base/core/governance/resolution/domain/values/minutes-change.value"

export type WrittenConsentCommand = Props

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

export class WrittenConsentValue {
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

  /** 意思表示の種類。対象者の同意と、監査役の異議。 */
  static readonly WRITTEN_DECLARATION_KINDS = ["consent", "objection"] as const

  /**
   * 決議の省略への意思表示の記録。対象者ごとの同意か、監査役の異議を、届いた日時、書面か電磁的記録か、その書面の添付とともに
   * 残す。追記だけで、一人に一つ。最後の同意が届いた日時を決議の日時とし、一人でも同意していなければ決議にしない。
   */
  static readonly schema = z.strictObject({
    id: resolutionFieldsRules.id,
    expected_revision: z.literal(0),
    written_resolution_id: resolutionFieldsRules.id,
    /** 同意した提案の版。 */
    proposal_revision: z.number().int().min(1).max(2147483647),
    /** 対象者か監査役の識別子。 */
    target_id: resolutionFieldsRules.id,
    kind: z.enum(WrittenConsentValue.WRITTEN_DECLARATION_KINDS),
    /** 意思表示が届いた日時。 */
    declared_at: resolutionFieldsRules.instant,
    form: z.enum(MinutesChangeValue.MINUTES_FORMS),
    document: resolutionFieldsRules.resolutionAttachmentSchema.nullable(),
    note: resolutionFieldsRules.text(1000).nullable(),
  })
}
