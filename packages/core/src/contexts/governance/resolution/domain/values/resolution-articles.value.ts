import { z } from "zod"

type Props = Readonly<{
  expected_revision: number
  board_written_resolution: boolean
  effective_on: string
  article_reference: string
  document: { attachment_id: string; sha256: string } | null
  reason: string
}>

/**
 * 決議の省略に関する定款の定めの版。取締役会の決議の省略（会社法370条）を定款で定めたかを、有効日と定款の条の参照とともに
 * 版で持つ。有効日は前の版より前にしない。定款の解釈はしない。
 */
export class ResolutionArticlesValue {
  private static readonly dateSchema = z.iso
    .date()
    .refine((value) => value >= "1900-01-01", "date out of range")

  /** Systemの添付の識別子と、内容のハッシュ。保存のときに、記録する人が預けた添付として確かめて紐付ける。 */
  private static readonly attachmentSchema = z.strictObject({
    attachment_id: z.uuid().lowercase(),
    sha256: z.string().regex(/^[0-9a-f]{64}$/u),
  })

  private static readonly schema = z.strictObject({
    expected_revision: z.number().int().min(0).max(2147483646),
    board_written_resolution: z.boolean(),
    effective_on: ResolutionArticlesValue.dateSchema,
    /** 定款の条の参照。第何条など。 */
    article_reference: z.string().trim().min(1).max(300),
    document: ResolutionArticlesValue.attachmentSchema.nullable(),
    reason: z.string().trim().min(1).max(1000),
  })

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

  get revision() {
    return this.expected_revision + 1
  }

  /** 定款の定めの記録の識別子。会社に一つだけ持つ。 */
  static readonly RESOLUTION_ARTICLES_ID = "00000000-0000-4000-8000-000000000370"
}
