import type { ContractChangeValue } from "@open-base/core/commerce/contract/domain/values/contract-change.value"

type Field = keyof ContractChangeValue

export class ContractTransitionService {
  /** 契約の内容ではない項目。担当の従業員も含め、どの版でも替えられるようにする。 */
  private static readonly RECORD_FIELDS = new Set<string>([
    "expected_revision",
    "change",
    "reason",
    "owner_employee_id",
    "documents",
    "status",
    "termination",
  ])
  private static readonly COUNTERPARTY_VERSION: readonly Field[] = [
    "counterparty_revision",
    "counterparty_name",
  ]
  private static readonly AMENDABLE: readonly Field[] = [
    ...ContractTransitionService.COUNTERPARTY_VERSION,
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
  private static readonly CORRECTABLE: readonly Field[] = [
    ...ContractTransitionService.AMENDABLE,
    "counterparty_role",
    "concluded_on",
    "starts_on",
  ]

  /** 版の記録の項目と、変えてよい項目を除いて、契約の内容が同じかを比べる。 */
  sameTerms(a: ContractChangeValue, b: ContractChangeValue, allowed: readonly Field[] = []) {
    const omitted = new Set<string>([...ContractTransitionService.RECORD_FIELDS, ...allowed])

    const terms = (value: ContractChangeValue) =>
      JSON.stringify(Object.entries(value).filter((entry) => !omitted.has(entry[0])))

    return terms(a) === terms(b)
  }

  private renews(previous: ContractChangeValue, next: ContractChangeValue) {
    return (
      previous.status === "active" &&
      previous.renewal.type !== "none" &&
      next.starts_on === previous.renewsOn &&
      this.sameTerms(previous, next, [
        ...ContractTransitionService.COUNTERPARTY_VERSION,
        "starts_on",
        "ends_on",
      ])
    )
  }

  private terminates(previous: ContractChangeValue, next: ContractChangeValue) {
    const on = next.termination?.terminated_on

    return (
      previous.status === "active" &&
      on !== undefined &&
      on >= previous.starts_on &&
      (previous.ends_on === null || on <= previous.ends_on) &&
      this.sameTerms(previous, next)
    )
  }

  /**
   * 直前の版から次の版へ移れるか。締結前の版だけを、内容を自由に直した締結前の版か、締結した版にできる。取消した契約には
   * 版を足せない。
   */
  allowsTransition(previous: ContractChangeValue, next: ContractChangeValue) {
    const termination = JSON.stringify(previous.termination) === JSON.stringify(next.termination)

    switch (next.change.type) {
      case "drafted":
      case "concluded":
        return previous.status === "draft"
      case "amended":
        return (
          previous.status === "active" &&
          next.change.effective_on >= previous.starts_on &&
          this.sameTerms(previous, next, ContractTransitionService.AMENDABLE) &&
          !this.sameTerms(previous, next)
        )
      case "renewed":
        return this.renews(previous, next)
      case "corrected":
        return (
          previous.status === next.status &&
          this.sameTerms(previous, next, ContractTransitionService.CORRECTABLE) &&
          (!this.sameTerms(previous, next) ||
            !termination ||
            previous.owner_employee_id !== next.owner_employee_id ||
            previous.documents.length !== next.documents.length)
        )
      case "terminated":
        return this.terminates(previous, next)
      case "voided":
        return termination && this.sameTerms(previous, next)
    }
  }

  /**
   * 取引先の台帳に照合する範囲。締結前の版と、新しく合意する版は有効な取引先、取引先の版を直す訂正は版だけを照合する。
   */
  counterpartyCheck(previous: ContractChangeValue | null, next: ContractChangeValue) {
    const type = next.change.type

    if (type === "drafted" || type === "concluded" || type === "amended" || type === "renewed") {
      return "active" as const
    }

    return type === "corrected" &&
      previous !== null &&
      ContractTransitionService.COUNTERPARTY_VERSION.some((key) => previous[key] !== next[key])
      ? ("version" as const)
      : ("none" as const)
  }
}
