import type { Context } from "@open-base/core/lib/database/execution-context"
import { LeadRepository } from "@open-base/core/marketing/lead/infrastructure/repositories/lead.repository"

type Props = Readonly<{
  ids?: readonly string[]
  search?: string
  organization_id?: string
  /** 担当の従業員。null は、担当が決まっていないリード。 */
  owner_employee_id?: string | null
  status?: "new" | "working" | "nurturing" | "excluded"
  source?: string
  region?: string
  industry?: string
  min_employee_count?: number
  max_employee_count?: number
  acquired_from?: string
  acquired_until?: string
}>

/**
 * 条件に当たる全てのリードの識別子と、対象外か、電話を断ったか、宣伝のメールを断ったかを返す。同じ番号かアドレスを持つ
 * ほかのリードが断ったことも数える。まとめて声を掛ける名簿を作るときに使う。氏名、連絡先、断った理由は返さない。どの印で
 * 外すかは、手段を知っている使う側が決める。
 */
export class ReadLeadRefusals {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    return new LeadRepository(this.c).refusals(props)
  }
}
