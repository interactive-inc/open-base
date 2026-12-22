import { z } from "zod"
import { shareholderFieldsRules } from "@open-base/core/governance/shareholder/lib/shareholder-fields-rules"

export type ShareholderKind = (typeof ShareholderChangeValue.SHAREHOLDER_KINDS)[number]

type Props = Readonly<{
  id: string
  expected_revision: number
  kind: "individual" | "corporation"
  name: string
  address: string
  effective_on: string
  reason: string
}>

export class ShareholderChangeValue {
  readonly id
  readonly expected_revision
  readonly kind
  readonly name
  readonly address
  readonly effective_on
  readonly reason

  constructor(props: Props) {
    const value = ShareholderChangeValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.kind = value.kind
    this.name = value.name
    this.address = value.address
    this.effective_on = value.effective_on
    this.reason = value.reason
    Object.freeze(this)
  }

  /** 株主の区分。個人と法人。個人の氏名と住所は個人の株主の情報を読む権限が無い人には返さない。 */
  static readonly SHAREHOLDER_KINDS = ["individual", "corporation"] as const

  /**
   * 株主名簿の記載。氏名か名称と住所は名簿に書いたとおりに受け取ったまま残す。区分は最初の版から変えず、有効日は前の版
   * より前にしない。社外の人物や組織、従業員とは自動で結び付けず、結び付けは別の記録で人が残す。
   */
  static readonly schema = z.strictObject({
    id: shareholderFieldsRules.id,
    expected_revision: shareholderFieldsRules.revision,
    kind: z.enum(ShareholderChangeValue.SHAREHOLDER_KINDS),
    /** 株主の氏名か名称。名簿に書いたとおり。 */
    name: shareholderFieldsRules.asGiven(300),
    /** 株主の住所。名簿に書いたとおり。 */
    address: shareholderFieldsRules.asGiven(500),
    effective_on: shareholderFieldsRules.date,
    reason: shareholderFieldsRules.text(1000),
  })
}
