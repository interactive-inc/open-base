import { requireActiveParty } from "@open-base/core/external/counterparty/interface/queries/require-active-party"

/** 保存と同じバッチで最新の版を検査する。対象なし・利用停止なら全体を取り消す。 */
export function requireActiveCustomer(db: D1Database, id: string, date: string) {
  return requireActiveParty(db, id, "customer", date)
}
