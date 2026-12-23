import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  issued_shares: number
  effective_on: string
  reason: string
}>

/**
 * 株式の種類の版。名前と、その種類の発行済みの株式の総数を、有効日とともに会社の設定として持つ。有効日は前の版より
 * 前にしない。種類株式を発行しない会社も、普通株式を一つの種類として登録する。
 */
export class ShareClassValue {
  /** 株式の数の上限。JSONの整数として誤差なく扱える範囲に収める。 */
  private static readonly MAX_SHARES = 1_000_000_000_000

  private static readonly schema = z.strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    name: z.string().trim().min(1).max(100),
    /** 有効日の時点で、その種類の発行済みの株式の総数。異動の後の持株の合計と一致させる。 */
    issued_shares: z.number().int().min(0).max(ShareClassValue.MAX_SHARES),
    effective_on: z.iso.date().refine((value) => value >= "1900-01-01", "date out of range"),
    reason: z.string().trim().min(1).max(1000),
  })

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

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }
}
