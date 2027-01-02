import type { ApplicationChangeValue } from "@open-base/core/recruitment/recruitment/domain/values/application-change.value"
import type { PostingChangeValue } from "@open-base/core/recruitment/recruitment/domain/values/posting-change.value"

type Field = keyof ApplicationChangeValue

export class ApplicationTransitionService {
  private static readonly RECORD_FIELDS = new Set<string>(["expected_revision", "change", "reason"])

  private static readonly CLOSING: readonly Field[] = ["status", "closed_on"]

  /** 版の記録の項目と、変えてよい項目を除いて、応募の内容が同じか。 */
  sameApplication(
    a: ApplicationChangeValue,
    b: ApplicationChangeValue,
    allowed: readonly Field[] = [],
  ) {
    const omitted = new Set<string>([...ApplicationTransitionService.RECORD_FIELDS, ...allowed])

    const content = (value: ApplicationChangeValue) =>
      JSON.stringify(Object.entries(value).filter((entry) => !omitted.has(entry[0])))

    return content(a) === content(b)
  }

  private evaluates(
    previous: ApplicationChangeValue,
    next: ApplicationChangeValue,
    employeeId: string,
  ) {
    const added = next.evaluations.at(-1)

    return (
      previous.status === "screening" &&
      next.evaluations.length === previous.evaluations.length + 1 &&
      JSON.stringify(next.evaluations.slice(0, -1)) === JSON.stringify(previous.evaluations) &&
      added?.stage === previous.stage &&
      added.evaluator_id === employeeId &&
      this.sameApplication(previous, next, ["evaluations"])
    )
  }

  private advances(
    previous: ApplicationChangeValue,
    next: ApplicationChangeValue,
    stages: string[],
  ) {
    const index = stages.indexOf(previous.stage)

    return (
      previous.status === "screening" &&
      index >= 0 &&
      stages[index + 1] === next.stage &&
      this.sameApplication(previous, next, ["stage"])
    )
  }

  private proposes(
    previous: ApplicationChangeValue,
    next: ApplicationChangeValue,
    stages: string[],
  ) {
    const ready =
      (previous.status === "screening" && stages.at(-1) === previous.stage) ||
      (previous.status === "offer_proposed" &&
        JSON.stringify(previous.offer) !== JSON.stringify(next.offer))

    return ready && this.sameApplication(previous, next, ["status", "offer"])
  }

  /**
   * 直前の版から次の版へ移れるか。合否の判断と内定の案は選考に関わる人が記録し、
   * 内定は承認を受けた案の版からだけ出せる。引き渡した後は版を足せない。
   */
  allowsApplicationTransition(
    previous: ApplicationChangeValue,
    next: ApplicationChangeValue,
    posting: PostingChangeValue,
    employeeId: string,
  ) {
    const from = (...statuses: ApplicationChangeValue["status"][]) =>
      statuses.includes(previous.status)

    switch (next.change.type) {
      case "applied":
        return false
      case "evaluated":
        return this.evaluates(previous, next, employeeId)
      case "advanced":
        return this.advances(previous, next, posting.stages)
      case "rejected":
        return (
          from("screening", "offer_proposed") &&
          this.sameApplication(previous, next, ApplicationTransitionService.CLOSING)
        )
      case "withdrawn":
      case "cancelled":
        return (
          from("screening", "offer_proposed", "offered") &&
          this.sameApplication(previous, next, ApplicationTransitionService.CLOSING)
        )
      case "offer_proposed":
        return this.proposes(previous, next, posting.stages)
      case "offered":
        return from("offer_proposed") && this.sameApplication(previous, next, ["status"])
      case "responded":
        return (
          from("offered") &&
          this.sameApplication(previous, next, ["status", "response", "closed_on"])
        )
      case "handed_over":
        return (
          from("accepted") &&
          this.sameApplication(previous, next, ["status", "handover"]) &&
          next.handover !== null &&
          next.handover.handed_over_on >= (previous.response?.responded_on ?? previous.applied_on)
        )
      case "corrected":
        return (
          previous.status === next.status &&
          this.sameApplication(previous, next, ["candidate", "applied_on", "closed_on"]) &&
          !this.sameApplication(previous, next)
        )
    }
  }
}
