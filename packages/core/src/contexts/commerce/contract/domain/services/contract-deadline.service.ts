import { contractDateRules } from "@open-base/core/commerce/contract/lib/contract-date-rules"
import type { ContractChangeValue } from "@open-base/core/commerce/contract/domain/values/contract-change.value"

export class ContractDeadlineService {
  /**
   * 有効な契約で次に判断が要る日。更新の定めがあれば終了日から更新の申し出の日数を引いた日、
   * 無ければ終了日。終了日の無い契約と、解約・取消した契約は null。
   */
  contractDeadline(contract: ContractChangeValue) {
    if (contract.status !== "active" || contract.ends_on === null) {
      return null
    }

    return contract.renewal.type === "none"
      ? contract.ends_on
      : contractDateRules.shiftDate(contract.ends_on, -contract.renewal.notice_days)
  }
}
