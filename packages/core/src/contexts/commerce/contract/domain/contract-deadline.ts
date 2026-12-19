import type { ContractCommand } from "@open-base/core/commerce/contract/domain/contract-command"

/** 暦日を日数だけずらす。日付は `YYYY-MM-DD` の UTC の暦日として扱う。 */
export function shiftDate(date: string, days: number) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10)
}

/**
 * 有効な契約で次に判断が要る日。更新の定めがあれば終了日から更新の申し出の日数を引いた日、
 * 無ければ終了日。終了日の無い契約と、解約・取消した契約は null。
 */
export function contractDeadline(contract: ContractCommand) {
  if (contract.status !== "active" || contract.ends_on === null) return null
  return contract.renewal.type === "none"
    ? contract.ends_on
    : shiftDate(contract.ends_on, -contract.renewal.notice_days)
}
