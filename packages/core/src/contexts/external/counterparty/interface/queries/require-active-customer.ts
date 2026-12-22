import type { Context } from "@open-base/core/lib/database/execution-context"
import { RequireActiveParty } from "@open-base/core/external/counterparty/interface/queries/require-active-party"

/** 保存と同じバッチで最新の版を検査する。対象なし・利用停止なら全体を取り消す。 */
export class RequireActiveCustomer {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(id: string, date: string) {
    return new RequireActiveParty(this.c).execute(id, "customer", date)
  }
}
