import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"

type Props = Readonly<{
  id: number
  createdAt: number
  actorAccountId: AccountIdValue["value"] | null
  actorEmployeeId: EmployeeId | null
  /** 読む列の順に並べた文字列の大きさ。値の無い列はnull。 */
  byteLengths: ReadonlyArray<number | null>
  /** 全ての列を16進で一度に読むときの、応答の大きさの上限の見積もり。 */
  wireBytes: number
}>

/** 監査の一件が持つ文字列の大きさ。本文を読む前に、一度に読めるか分けて読むかを決める。 */
export class AuditTextLayoutValue {
  /** 一つの断片の上限。16進にした値と付随する項目を足しても、D1の一行の上限を超えない。 */
  static readonly maxChunkBytes = 999_000

  static readonly maxRowBytes = 2_000_000

  readonly id: Props["id"]
  readonly createdAt: Props["createdAt"]
  readonly actorAccountId: Props["actorAccountId"]
  readonly actorEmployeeId: Props["actorEmployeeId"]
  readonly byteLengths: Props["byteLengths"]
  readonly wireBytes: Props["wireBytes"]

  constructor(props: Props) {
    this.id = props.id
    this.createdAt = props.createdAt
    this.actorAccountId = props.actorAccountId
    this.actorEmployeeId = props.actorEmployeeId
    this.byteLengths = props.byteLengths
    this.wireBytes = props.wireBytes
    Object.freeze(this)
  }

  get textBytes(): number {
    return this.byteLengths.reduce<number>((total, byteLength) => total + (byteLength ?? 0), 0)
  }

  get maxTextBytes(): number {
    return Math.max(0, ...this.byteLengths.map((byteLength) => byteLength ?? 0))
  }

  /** 列ごとには読めても、合わせると一行の上限を超えることがあるため、両方を確かめる。 */
  get isReadableAtOnce(): boolean {
    return (
      this.maxTextBytes <= AuditTextLayoutValue.maxChunkBytes &&
      this.wireBytes < AuditTextLayoutValue.maxRowBytes
    )
  }

  /** 大きさを調べた後に、別の行へ替わっていないか。 */
  isSameEvent(row: Readonly<Record<string, unknown>>): boolean {
    return (
      row.id === this.id &&
      row.created_at === this.createdAt &&
      row.actor_account_id === this.actorAccountId &&
      row.actor_employee_id === this.actorEmployeeId
    )
  }
}
