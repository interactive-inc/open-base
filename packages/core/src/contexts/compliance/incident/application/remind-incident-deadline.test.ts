import { ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import {
  type IncidentReminder,
  IncidentNotificationAdapter,
} from "@open-base/core/compliance/incident/infrastructure/adapters/incident-notification.adapter"
import { IncidentDirectoryAdapter } from "@open-base/core/compliance/incident/infrastructure/adapters/incident-directory.adapter"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { IncidentRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident.repository"
import { IncidentReportRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident-report.repository"
import type { IncidentChange } from "@open-base/core/compliance/incident/domain/values/incident-change.value"
import { expect, test } from "vitest"
import { RemindIncidentDeadline } from "@open-base/core/compliance/incident/application/remind-incident-deadline"
import {
  stateOf,
  storedReportOf,
} from "@open-base/core/compliance/incident/test/application.test-support"
import {
  dateOf,
  employeeId,
  incidentOf,
  reportOf,
  failureOf,
} from "@open-base/core/compliance/incident/test/incident.test-support"

const accountId = "abababab-abab-4bab-8bab-abababababab"

function fake(
  incident: IncidentChange | null,
  options: {
    reports?: ReturnType<typeof reportOf>[]
    account?: string | null
    gdpr?: boolean
  } = {},
) {
  const reminded: IncidentReminder[] = []
  let pending: IncidentReminder | undefined
  const context = {
    now: new Date("2027-04-10"),
    notificationAdapter: repositoryFake(IncidentNotificationAdapter, {
      publication: (input) => {
        pending = input
        return []
      },
    }),
    incidentsRepository: repositoryFake(IncidentRepository, {
      remind: async () => {
        if (!pending) {
          throw new Error("missing notification")
        }
        reminded.push(pending)
        return null
      },
      readState: async () => (incident ? stateOf(incident) : null),
    }),
    reportsRepository: repositoryFake(IncidentReportRepository, {
      listFor: async () => (options.reports ?? []).map(storedReportOf),
    }),
  }
  const dependencies = {
    gdprApplies: options.gdpr ?? false,
    dateOf,
    today: "2026-01-01",
    directoryAdapter: repositoryFake(IncidentDirectoryAdapter, {
      recipientOf: async () => (options.account === undefined ? accountId : options.account),
    }),
  }
  return { context, dependencies, reminded }
}

const assigned = incidentOf({ assignee_employee_id: employeeId })

test("未了の期限を担当者に知らせ、事故、期限、最後の日で通知を一度だけにする", async () => {
  const { context, dependencies, reminded } = fake(assigned)
  expect(
    await new RemindIncidentDeadline(unitContext, { ...context, ...dependencies }).execute({
      incidentId: assigned.id,
      deadline: "final",
    }),
  ).toEqual({
    incident_id: assigned.id,
    deadline: "final",
    due_on: "2027-05-10",
    publication_key: `incident:${assigned.id}:final:2027-05-10`,
  })
  expect(reminded).toEqual([
    {
      revision: 1,
      incidentId: assigned.id,
      deadline: "final",
      dueOn: "2027-05-10",
      accountId,
      publicationKey: `incident:${assigned.id}:final:2027-05-10`,
    },
  ])
})

test("満たした期限、当てない期限、担当者のいない事故、在籍しない担当者には知らせない", async () => {
  const final = reportOf(assigned.id, { kind: "final_report" })
  const met = fake(assigned, { reports: [final] })
  expect(
    failureOf(
      await new RemindIncidentDeadline(unitContext, {
        ...met.context,
        ...met.dependencies,
      }).execute({
        incidentId: assigned.id,
        deadline: "preliminary",
      }),
    ),
  ).toEqual([ConflictError, "incident_deadline_met"])
  const gdpr = fake(assigned)
  expect(
    failureOf(
      await new RemindIncidentDeadline(unitContext, {
        ...gdpr.context,
        ...gdpr.dependencies,
      }).execute({
        incidentId: assigned.id,
        deadline: "gdpr",
      }),
    ),
  ).toEqual([ConflictError, "incident_deadline_unavailable"])
  const unassigned = incidentOf()
  const none = fake(unassigned)
  expect(
    failureOf(
      await new RemindIncidentDeadline(unitContext, {
        ...none.context,
        ...none.dependencies,
      }).execute({
        incidentId: unassigned.id,
        deadline: "final",
      }),
    ),
  ).toEqual([ConflictError, "incident_assignee_unset"])
  const gone = fake(assigned, { account: null })
  expect(
    failureOf(
      await new RemindIncidentDeadline(unitContext, {
        ...gone.context,
        ...gone.dependencies,
      }).execute({
        incidentId: assigned.id,
        deadline: "final",
      }),
    ),
  ).toEqual([ConflictError, "incident_assignee_unavailable"])
  expect(gone.reminded).toEqual([])
  const closed = fake({ ...assigned, status: "closed" })
  expect(
    failureOf(
      await new RemindIncidentDeadline(unitContext, {
        ...closed.context,
        ...closed.dependencies,
      }).execute({ incidentId: assigned.id, deadline: "final" }),
    ),
  ).toEqual([ConflictError, "incident_closed"])
})

test("通知保存時に事故の版が変わったら、送信済みとして扱わず競合を伝える", async () => {
  const fixture = fake(assigned)
  const reminder = new RemindIncidentDeadline(unitContext, {
    ...fixture.context,
    ...fixture.dependencies,
    incidentsRepository: repositoryFake(
      IncidentRepository,
      { remind: async () => new ConflictError("catalog_write_conflict") },
      fixture.context.incidentsRepository,
    ),
  })
  expect(failureOf(await reminder.execute({ incidentId: assigned.id, deadline: "final" }))).toEqual(
    [ConflictError, "catalog_write_conflict"],
  )
  expect(fixture.reminded).toEqual([])
})

test("通知を作れなければ担当者への通知や監査を保存しない", async () => {
  const fixture = fake(assigned)
  const notificationAdapter = repositoryFake(IncidentNotificationAdapter, {
    publication: () => new Error("notification unavailable"),
  })
  const reminder = new RemindIncidentDeadline(unitContext, {
    ...fixture.context,
    ...fixture.dependencies,
    notificationAdapter,
  })
  const result = await reminder.execute({ incidentId: assigned.id, deadline: "final" })
  expect(failureOf(result)).toEqual([UnavailableError, "incident_notification_unavailable"])
  expect(fixture.reminded).toEqual([])
})
