import { expect, test } from "vitest"
import { remindIncidentDeadline } from "@open-base/core/compliance/incident/application/remind-incident-deadline"
import {
  guardOf,
  stateOf,
  storedReportOf,
} from "@open-base/core/compliance/incident/application/application.test-support"
import type { IncidentCommand } from "@open-base/core/compliance/incident/domain/incident-command"
import {
  dateOf,
  employeeId,
  incidentOf,
  reportOf,
} from "@open-base/core/compliance/incident/domain/incident.test-support"

const accountId = "abababab-abab-4bab-8bab-abababababab"

function fake(
  incident: IncidentCommand | null,
  options: {
    reports?: ReturnType<typeof reportOf>[]
    account?: string | null
    gdpr?: boolean
  } = {},
) {
  const reminded: Array<{ revision: number; effects: readonly D1PreparedStatement[] }> = []
  const notified: unknown[] = []
  const context = {
    incidents: {
      readState: async () => (incident ? stateOf(incident) : null),
      remind: async (_id: string, revision: number, effects: readonly D1PreparedStatement[]) => {
        reminded.push({ revision, effects })
        return null
      },
    },
    reports: { listFor: async () => (options.reports ?? []).map(storedReportOf) },
  }
  const preparation = {
    gdprApplies: options.gdpr ?? false,
    dateOf,
    recipientOf: async () => (options.account === undefined ? accountId : options.account),
    notify: (input: unknown) => {
      notified.push(input)
      return [guardOf("notification")]
    },
  }
  return { context, preparation, reminded, notified }
}

const assigned = incidentOf({ assignee_employee_id: employeeId })

test("未了の期限を担当者に知らせ、事故、期限、最後の日で通知を一度だけにする", async () => {
  const { context, preparation, reminded, notified } = fake(assigned)
  expect(
    await remindIncidentDeadline(context, assigned.id, { deadline: "final" }, preparation),
  ).toEqual({
    incident_id: assigned.id,
    deadline: "final",
    due_on: "2027-05-10",
    publication_key: `incident:${assigned.id}:final:2027-05-10`,
  })
  expect(notified).toEqual([
    {
      incidentId: assigned.id,
      deadline: "final",
      dueOn: "2027-05-10",
      accountId,
      publicationKey: `incident:${assigned.id}:final:2027-05-10`,
    },
  ])
  expect(reminded).toEqual([{ revision: 1, effects: [guardOf("notification")] }])
})

test("満たした期限、当てない期限、担当者のいない事故、在籍しない担当者には知らせない", async () => {
  const final = reportOf(assigned.id, { kind: "final_report" })
  const met = fake(assigned, { reports: [final] })
  expect(
    await remindIncidentDeadline(
      met.context,
      assigned.id,
      { deadline: "preliminary" },
      met.preparation,
    ),
  ).toBe("incident_deadline_met")
  const gdpr = fake(assigned)
  expect(
    await remindIncidentDeadline(gdpr.context, assigned.id, { deadline: "gdpr" }, gdpr.preparation),
  ).toBe("incident_deadline_unavailable")
  const unassigned = incidentOf()
  const none = fake(unassigned)
  expect(
    await remindIncidentDeadline(
      none.context,
      unassigned.id,
      { deadline: "final" },
      none.preparation,
    ),
  ).toBe("incident_assignee_unset")
  const gone = fake(assigned, { account: null })
  expect(
    await remindIncidentDeadline(
      gone.context,
      assigned.id,
      { deadline: "final" },
      gone.preparation,
    ),
  ).toBe("incident_assignee_unavailable")
  expect(gone.reminded).toEqual([])
  const closed = fake({ ...assigned, status: "closed" })
  expect(
    await remindIncidentDeadline(
      closed.context,
      assigned.id,
      { deadline: "final" },
      closed.preparation,
    ),
  ).toBe("incident_closed")
})
