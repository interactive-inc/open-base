import type { Context } from "@open-base/core/lib/database/execution-context"
import { RequireActiveParty } from "@open-base/core/external/counterparty/interface/queries/require-active-party"

type Props = Readonly<{
  id: string
  date: string
}>

/** 保存と同じバッチで最新の版を検査する。対象なし・利用停止なら全体を取り消す。 */
export class RequireActiveCustomer {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props) {
    return new RequireActiveParty(this.c).execute({
      id: props.id,
      role: "customer",
      date: props.date,
    })
  }
}
