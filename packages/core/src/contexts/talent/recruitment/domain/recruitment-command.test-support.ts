import type { ApplicationCommand } from "@open-base/core/talent/recruitment/domain/application-command"
import type { PostingCommand } from "@open-base/core/talent/recruitment/domain/posting-command"
import type { WorkingConditions } from "@open-base/core/talent/recruitment/domain/working-conditions"

export const selector = crypto.randomUUID()
export const interviewer = crypto.randomUUID()

export const conditions: WorkingConditions = {
  employer: "Example Company",
  duties: "Customer support",
  duties_scope: "Duties set by the company",
  work_place: "Head office",
  work_place_scope: "Offices set by the company",
  contract: { type: "indefinite" },
  part_time: false,
  dispatch: false,
  trial_period: "Three months",
  hours: "9:00 to 18:00 with a one hour break, overtime may occur",
  holidays: "Saturdays, Sundays and public holidays",
  wages: "Monthly salary of 250000 yen",
  insurance: "Employment, workers' accident, health and pension insurance",
  smoking: "No smoking indoors",
  non_regular: null,
}

export const posting: PostingCommand = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "Support specialist",
  conditions,
  stages: ["Documents", "Interview", "Final interview"],
  selectors: [selector, interviewer],
  retention_days: 180,
  status: "open",
  change: { type: "opened" },
  reason: "Open a position",
}

export const applied: ApplicationCommand = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  posting_id: posting.id,
  posting_revision: 1,
  candidate_id: crypto.randomUUID(),
  candidate: {
    name: "Example Candidate",
    email: "candidate@example.com",
    phone: "000-0000-0000",
    note: null,
  },
  applied_on: "2026-06-01",
  stage: "Documents",
  status: "screening",
  evaluations: [],
  offer: null,
  response: null,
  closed_on: null,
  handover: null,
  change: { type: "applied" },
  reason: "Received",
}

const DERIVED = new Set(["proposed_by", "approval", "condition_differences", "erase_due_on"])

/** 前の版から、指定した項目と変更の種類を置き換えた次の版。 */
export function next(
  previous: ApplicationCommand,
  change: ApplicationCommand["change"],
  fields: Partial<ApplicationCommand> = {},
): ApplicationCommand {
  const command = Object.fromEntries(
    Object.entries(previous).filter(([key]) => !DERIVED.has(key)),
  ) as ApplicationCommand
  return {
    ...command,
    ...fields,
    expected_revision: previous.expected_revision + 1,
    change,
    reason: "Step",
  }
}
