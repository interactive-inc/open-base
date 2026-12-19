import type { ContractCommand } from "@open-base/core/commerce/contract/domain/contract-command"
import { shiftDate } from "@open-base/core/commerce/contract/domain/contract-deadline"

type Field = keyof ContractCommand
const RECORD_FIELDS = new Set<string>([
  "expected_revision",
  "change",
  "reason",
  "documents",
  "status",
  "termination",
  "deadline_on",
])
const COUNTERPARTY_VERSION: readonly Field[] = ["counterparty_revision", "counterparty_name"]
const AMENDABLE: readonly Field[] = [
  ...COUNTERPARTY_VERSION,
  "name",
  "reference",
  "kind",
  "consumer",
  "formation",
  "ends_on",
  "renewal",
  "termination_notice_days",
  "pricing",
  "pricing_note",
  "obligations",
  "terms",
]
const CORRECTABLE: readonly Field[] = [
  ...AMENDABLE,
  "counterparty_role",
  "concluded_on",
  "starts_on",
]

/** 版の記録の項目と、変えてよい項目を除いて、契約の内容が同じかを比べる。 */
export function sameTerms(a: ContractCommand, b: ContractCommand, allowed: readonly Field[] = []) {
  const omitted = new Set<string>([...RECORD_FIELDS, ...allowed])
  const terms = (value: ContractCommand) =>
    JSON.stringify(Object.entries(value).filter(([key]) => !omitted.has(key)))
  return terms(a) === terms(b)
}

function renews(previous: ContractCommand, next: ContractCommand) {
  return (
    previous.status === "active" &&
    previous.renewal.type !== "none" &&
    previous.ends_on !== null &&
    next.starts_on === shiftDate(previous.ends_on, 1) &&
    sameTerms(previous, next, [...COUNTERPARTY_VERSION, "starts_on", "ends_on"])
  )
}

function terminates(previous: ContractCommand, next: ContractCommand) {
  const on = next.termination?.terminated_on
  return (
    previous.status === "active" &&
    on !== undefined &&
    on >= previous.starts_on &&
    (previous.ends_on === null || on <= previous.ends_on) &&
    sameTerms(previous, next)
  )
}

/** 直前の版から次の版へ移れるか。締結は最初の版だけで、取消した契約には版を足せない。 */
export function allowsTransition(previous: ContractCommand, next: ContractCommand) {
  const termination = JSON.stringify(previous.termination) === JSON.stringify(next.termination)
  switch (next.change.type) {
    case "concluded":
      return false
    case "amended":
      return (
        previous.status === "active" &&
        next.change.effective_on >= previous.starts_on &&
        sameTerms(previous, next, AMENDABLE) &&
        !sameTerms(previous, next)
      )
    case "renewed":
      return renews(previous, next)
    case "corrected":
      return (
        previous.status === next.status &&
        sameTerms(previous, next, CORRECTABLE) &&
        (!sameTerms(previous, next) || !termination)
      )
    case "terminated":
      return terminates(previous, next)
    case "voided":
      return termination && sameTerms(previous, next)
  }
}

/** 取引先の台帳に照合する範囲。新しく合意する版は有効な取引先、取引先の版を直す訂正は版だけを照合する。 */
export function counterpartyCheck(previous: ContractCommand | null, next: ContractCommand) {
  const type = next.change.type
  if (type === "concluded" || type === "amended" || type === "renewed") return "active" as const
  return type === "corrected" &&
    previous !== null &&
    COUNTERPARTY_VERSION.some((key) => previous[key] !== next[key])
    ? ("version" as const)
    : ("none" as const)
}
