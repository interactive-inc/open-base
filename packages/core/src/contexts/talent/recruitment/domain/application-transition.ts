import type { ApplicationCommand } from "@open-base/core/talent/recruitment/domain/application-command"
import type { PostingSnapshot } from "@open-base/core/talent/recruitment/domain/entities/posting.entity"

type Field = keyof ApplicationCommand
const RECORD_FIELDS = new Set<string>(["expected_revision", "change", "reason"])
const CLOSING: readonly Field[] = ["status", "closed_on"]

/** 版の記録の項目と、変えてよい項目を除いて、応募の内容が同じか。 */
export function sameApplication(
  a: ApplicationCommand,
  b: ApplicationCommand,
  allowed: readonly Field[] = [],
) {
  const omitted = new Set<string>([...RECORD_FIELDS, ...allowed])
  const content = (value: ApplicationCommand) =>
    JSON.stringify(Object.entries(value).filter(([key]) => !omitted.has(key)))
  return content(a) === content(b)
}

function evaluates(previous: ApplicationCommand, next: ApplicationCommand, employeeId: string) {
  const added = next.evaluations.at(-1)
  return (
    previous.status === "screening" &&
    next.evaluations.length === previous.evaluations.length + 1 &&
    JSON.stringify(next.evaluations.slice(0, -1)) === JSON.stringify(previous.evaluations) &&
    added?.stage === previous.stage &&
    added.evaluator_id === employeeId &&
    sameApplication(previous, next, ["evaluations"])
  )
}

function advances(previous: ApplicationCommand, next: ApplicationCommand, stages: string[]) {
  const index = stages.indexOf(previous.stage)
  return (
    previous.status === "screening" &&
    index >= 0 &&
    stages[index + 1] === next.stage &&
    sameApplication(previous, next, ["stage"])
  )
}

function proposes(previous: ApplicationCommand, next: ApplicationCommand, stages: string[]) {
  const ready =
    (previous.status === "screening" && stages.at(-1) === previous.stage) ||
    (previous.status === "offer_proposed" &&
      JSON.stringify(previous.offer) !== JSON.stringify(next.offer))
  return ready && sameApplication(previous, next, ["status", "offer"])
}

/**
 * 直前の版から次の版へ移れるか。合否の判断と内定の案は選考に関わる人が記録し、
 * 内定は承認を受けた案の版からだけ出せる。引き渡した後は版を足せない。
 */
export function allowsApplicationTransition(
  previous: ApplicationCommand,
  next: ApplicationCommand,
  posting: PostingSnapshot,
  employeeId: string,
) {
  const from = (...statuses: ApplicationCommand["status"][]) => statuses.includes(previous.status)
  switch (next.change.type) {
    case "applied":
      return false
    case "evaluated":
      return evaluates(previous, next, employeeId)
    case "advanced":
      return advances(previous, next, posting.stages)
    case "rejected":
      return from("screening", "offer_proposed") && sameApplication(previous, next, CLOSING)
    case "withdrawn":
    case "cancelled":
      return (
        from("screening", "offer_proposed", "offered") && sameApplication(previous, next, CLOSING)
      )
    case "offer_proposed":
      return proposes(previous, next, posting.stages)
    case "offered":
      return from("offer_proposed") && sameApplication(previous, next, ["status"])
    case "responded":
      return from("offered") && sameApplication(previous, next, ["status", "response", "closed_on"])
    case "handed_over":
      return (
        from("accepted") &&
        sameApplication(previous, next, ["status", "handover"]) &&
        next.handover !== null &&
        next.handover.handed_over_on >= (previous.response?.responded_on ?? previous.applied_on)
      )
    case "corrected":
      return (
        previous.status === next.status &&
        sameApplication(previous, next, ["candidate", "applied_on", "closed_on"]) &&
        !sameApplication(previous, next)
      )
  }
}
