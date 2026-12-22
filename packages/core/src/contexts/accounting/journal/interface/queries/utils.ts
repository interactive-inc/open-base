import { z } from "zod"
import { AccountChangeValue } from "@open-base/core/accounting/journal/domain/values/account-change.value"

/** 他のcontextが指す勘定科目の最新の版。補助科目と有効期間は返さない。 */
export type JournalAccountHead = Readonly<{
  id: string
  revision: number
  code: string
  name: string
  normal_side: "debit" | "credit"
  status: "active" | "voided"
}>

export function toJournalAccountHead(row: {
  id: string
  revision: number
  snapshot_json: string
}): JournalAccountHead {
  const snapshot = AccountChangeValue.schema.parse(JSON.parse(row.snapshot_json))
  return {
    id: row.id,
    revision: row.revision,
    code: snapshot.code,
    name: snapshot.name,
    normal_side: AccountChangeValue.normalSideOf(snapshot.category),
    status: snapshot.status,
  }
}

/** SQLiteは合計を64bitの整数で返すので、文字列で受け取り、安全な整数に収まるものだけを数にする。 */
export function toYen(text: unknown) {
  const value = BigInt(
    z
      .string()
      .regex(/^-?\d+$/)
      .parse(text),
  )
  return value < BigInt(Number.MIN_SAFE_INTEGER) || value > BigInt(Number.MAX_SAFE_INTEGER)
    ? null
    : Number(value)
}
