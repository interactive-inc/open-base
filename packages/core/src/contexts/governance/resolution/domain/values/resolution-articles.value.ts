import { z } from "zod"
import { resolutionFieldsRules } from "@open-base/core/governance/resolution/lib/resolution-fields-rules"

export type ResolutionArticlesCommand = Props

type Props = Readonly<{
  expected_revision: number
  board_written_resolution: boolean
  effective_on: string
  article_reference: string
  document: { attachment_id: string; sha256: string } | null
  reason: string
}>

export class ResolutionArticlesValue {
  readonly expected_revision
  readonly board_written_resolution
  readonly effective_on
  readonly article_reference
  readonly document
  readonly reason

  constructor(props: Props) {
    const value = ResolutionArticlesValue.schema.parse(props)

    this.expected_revision = value.expected_revision
    this.board_written_resolution = value.board_written_resolution
    this.effective_on = value.effective_on
    this.article_reference = value.article_reference
    this.document = value.document
    this.reason = value.reason
    Object.freeze(this)
  }

  /** 定款の定めの記録の識別子。会社に一つだけ持つ。 */
  static readonly RESOLUTION_ARTICLES_ID = "00000000-0000-4000-8000-000000000370"

  /**
   * 決議の省略に関する定款の定めの版。取締役会の決議の省略（会社法370条）を定款で定めたかを、有効日と定款の条の参照とともに
   * 版で持つ。有効日は前の版より前にしない。定款の解釈はしない。
   */
  static readonly schema = z.strictObject({
    expected_revision: resolutionFieldsRules.revision,
    board_written_resolution: z.boolean(),
    effective_on: resolutionFieldsRules.date,
    /** 定款の条の参照。第何条など。 */
    article_reference: resolutionFieldsRules.text(300),
    document: resolutionFieldsRules.resolutionAttachmentSchema.nullable(),
    reason: resolutionFieldsRules.text(1000),
  })
}
