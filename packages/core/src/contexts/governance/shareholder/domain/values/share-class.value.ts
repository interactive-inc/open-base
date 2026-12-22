import { z } from "zod"
import { shareholderFieldsRules } from "@open-base/core/governance/shareholder/lib/shareholder-fields-rules"

export type ShareClassCommand = Props

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  issued_shares: number
  effective_on: string
  reason: string
}>

export class ShareClassValue {
  readonly id
  readonly expected_revision
  readonly name
  readonly issued_shares
  readonly effective_on
  readonly reason

  constructor(props: Props) {
    const value = ShareClassValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.name = value.name
    this.issued_shares = value.issued_shares
    this.effective_on = value.effective_on
    this.reason = value.reason
    Object.freeze(this)
  }

  /**
   * 株式の種類の版。名前と、その種類の発行済みの株式の総数を、有効日とともに会社の設定として持つ。有効日は前の版より
   * 前にしない。種類株式を発行しない会社も、普通株式を一つの種類として登録する。
   */
  static readonly schema = z.strictObject({
    id: shareholderFieldsRules.id,
    expected_revision: shareholderFieldsRules.revision,
    name: shareholderFieldsRules.text(100),
    /** 有効日の時点で、その種類の発行済みの株式の総数。異動の後の持株の合計と一致させる。 */
    issued_shares: z.number().int().min(0).max(shareholderFieldsRules.MAX_SHARES),
    effective_on: shareholderFieldsRules.date,
    reason: shareholderFieldsRules.text(1000),
  })
}
