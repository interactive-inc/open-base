import type { ApplicationChangeValue } from "@open-base/core/recruitment/recruitment/domain/values/application-change.value"
import type { PostingChangeValue } from "@open-base/core/recruitment/recruitment/domain/values/posting-change.value"

type ApplicationFields = ConstructorParameters<typeof ApplicationChangeValue>[0]
type PostingFields = ConstructorParameters<typeof PostingChangeValue>[0]

export const selector = crypto.randomUUID()
export const interviewer = crypto.randomUUID()

export const conditions: PostingFields["conditions"] = {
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

export const posting: PostingFields = {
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

export const applied: ApplicationFields = {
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

/** 前の版から、指定した項目と変更の種類を置き換えた次の版。 */
export function next(
  previous: ApplicationFields,
  change: ApplicationFields["change"],
  fields: Partial<ApplicationFields> = {},
): ApplicationFields {
  return {
    id: previous.id,
    posting_id: previous.posting_id,
    posting_revision: previous.posting_revision,
    candidate_id: previous.candidate_id,
    candidate: previous.candidate,
    applied_on: previous.applied_on,
    stage: previous.stage,
    status: previous.status,
    evaluations: previous.evaluations,
    offer: previous.offer,
    response: previous.response,
    closed_on: previous.closed_on,
    handover: previous.handover,
    ...fields,
    expected_revision: previous.expected_revision + 1,
    change,
    reason: fields.reason ?? "Step",
  }
}
