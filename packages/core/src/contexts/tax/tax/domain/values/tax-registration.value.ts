import { z } from "zod"

type Props = Readonly<{ number: string; effective_on: string; expires_on: string | null }>

/**
 * 適格請求書発行事業者の登録の期間。`expires_on` は登録の効力を失う日で、その日から登録が無い。
 * 番号は T と13桁の数字の形だけを確かめ、実在するかは公表サイトで確かめた結果として版の `confirmation` に残す。
 */
export class TaxRegistrationValue {
  private static readonly date = z.iso
    .date()
    .refine((value) => value >= "1900-01-01", "date out of range")

  private static readonly schema = z
    .strictObject({
      number: z.string().regex(/^T\d{13}$/),
      effective_on: TaxRegistrationValue.date,
      expires_on: TaxRegistrationValue.date.nullable(),
    })
    .refine((value) => value.expires_on === null || value.effective_on < value.expires_on, {
      message: "registration expires before it takes effect",
    })

  readonly number
  readonly effective_on
  readonly expires_on

  constructor(props: Props) {
    const fields = TaxRegistrationValue.schema.parse(props)

    this.number = fields.number
    this.effective_on = fields.effective_on
    this.expires_on = fields.expires_on
    Object.freeze(this)
  }

  /** その日に効力があるか。効力を生じた日を含み、効力を失う日を含まない。 */
  isEffectiveOn(date: string) {
    return this.effective_on <= date && (this.expires_on === null || date < this.expires_on)
  }

  /** 前の版の期間のままか、続いていた期間に効力を失う日だけを足したものか。 */
  keepsHistoryOf(previous: TaxRegistrationValue) {
    return (
      this.number === previous.number &&
      this.effective_on === previous.effective_on &&
      (previous.expires_on === null || this.expires_on === previous.expires_on)
    )
  }
}
