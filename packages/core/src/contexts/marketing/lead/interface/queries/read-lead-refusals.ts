import type { Context } from "@open-base/core/lib/database/execution-context"
import { LeadRepository } from "@open-base/core/marketing/lead/infrastructure/repositories/lead.repository"

type Props = Readonly<{
  on: string
  ids?: readonly string[]
  search?: string
  organization_id?: string
  /** 担当の従業員。null は、担当が決まっていないリード。 */
  owner_employee_id?: string | null
  status?: "new" | "working" | "nurturing" | "excluded" | "converted"
  source?: string
  region?: string
  industry?: string
  min_employee_count?: number
  max_employee_count?: number
  acquired_from?: string
  acquired_until?: string
}>

/**
 * 条件に当たる全てのリードの識別子と、もう当たらないか、電話を断ったか、FAXを断ったか、宣伝のメールを受け取れないかを返す。
 * もう当たらないのは、対象外のリードと、取引を始めて人物に当たるようになったリード。宣伝のメールを受け取れないのは、断ったか、
 * メールが届かなかったリード。同じ番号かアドレスを持つほかのリードの記録も数える。
 * まとめて声を掛ける名簿を作るときに使う。氏名、連絡先、断った理由は返さない。どの印で外すかは、手段を知っている使う側が
 * 決める。
 */
export class ReadLeadRefusals {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    return new LeadRepository(this.c).refusals(props, props.on)
  }
}
