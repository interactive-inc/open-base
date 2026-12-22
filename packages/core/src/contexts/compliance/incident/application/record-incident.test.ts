import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { IncidentDirectoryAdapter } from "@open-base/core/compliance/incident/infrastructure/adapters/incident-directory.adapter"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { IncidentRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident.repository"
import type { IncidentChange } from "@open-base/core/compliance/incident/domain/values/incident-change.value"
import { expect, test } from "vitest"
import { RecordIncident } from "@open-base/core/compliance/incident/application/record-incident"
import { stateOf } from "@open-base/core/compliance/incident/test/application.test-support"
import type { IncidentEntity } from "@open-base/core/compliance/incident/domain/entities/incident.entity"
import {
  employeeId,
  incidentOf,
  principalId,
  nextOf,
  now,
  failureOf,
} from "@open-base/core/compliance/incident/test/incident.test-support"

const execution = { now, today: "2026-01-01" }

function fake(
  state: {
    latest?: IncidentChange
    replay?: { snapshot: IncidentChange; revision: number }
  } = {},
) {
  const saved: IncidentEntity[] = []
  const checks: string[] = []
  const context = {
    incidentsRepository: repositoryFake(IncidentRepository, {
      load: async () => ({
        replay: state.replay ?? null,
        state: state.latest ? stateOf(state.latest) : null,
      }),
      save: async (incident: IncidentEntity) => {
        saved.push(incident)
        return { id: incident.id, revision: incident.baseRevision + 1 }
      },
    }),
  }
  const dependencies = {
    directoryAdapter: repositoryFake(IncidentDirectoryAdapter, {
      principalExists: async () => {
        checks.push("discoverer")
        return true
      },
      recipientOf: async (id: string) => {
        checks.push(`assignee:${id}`)
        return id === employeeId ? "account" : null
      },
    }),
  }
  return { context, dependencies, saved, checks }
}

test("最初の版で発見者を、担当者を替える版で担当者を確かめて保存する", async () => {
  const first = incidentOf({ assignee_employee_id: employeeId })
  const created = fake()
  expect(
    await new RecordIncident(unitContext, {
      ...created.context,
      ...created.dependencies,
    }).execute({
      ...execution,
      ...first,
      key: "key",
    }),
  ).toEqual({
    id: first.id,
    revision: 1,
  })
  expect(created.checks).toEqual(["discoverer", `assignee:${employeeId}`])
  const same = fake({ latest: first })
  await new RecordIncident(unitContext, { ...same.context, ...same.dependencies }).execute({
    ...execution,
    ...nextOf(first, { status: "closed" }),
    key: "key",
  })
  expect(same.checks).toEqual([])
  const other = "ffffffff-ffff-4fff-8fff-ffffffffffff"
  const changed = fake({ latest: first })
  expect(
    failureOf(
      await new RecordIncident(unitContext, {
        ...changed.context,
        ...changed.dependencies,
      }).execute({
        ...execution,
        ...nextOf(first, { assignee_employee_id: other }),
        key: "key",
      }),
    ),
  ).toEqual([NotFoundError, "incident_assignee_not_found"])
  expect(changed.saved).toEqual([])
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する", async () => {
  const first = incidentOf()
  const { context, dependencies, saved } = fake({ replay: { snapshot: first, revision: 1 } })
  expect(
    await new RecordIncident(unitContext, { ...context, ...dependencies }).execute({
      ...execution,
      ...first,
      discoverer: { principal_id: principalId, type: "principal" },
      key: "key",
    }),
  ).toEqual({
    id: first.id,
    revision: 1,
  })
  expect(
    failureOf(
      await new RecordIncident(unitContext, { ...context, ...dependencies }).execute({
        ...execution,
        ...first,
        title: "Other",
        key: "key",
      }),
    ),
  ).toEqual([ConflictError, "idempotency_key_reused"])
  expect(saved).toEqual([])
})

test("発見した日時を変える版は保存しない", async () => {
  const first = incidentOf()
  const { context, dependencies, saved } = fake({ latest: first })
  expect(
    failureOf(
      await new RecordIncident(unitContext, { ...context, ...dependencies }).execute({
        ...execution,
        ...nextOf(first, { discovered_at: "2027-04-09T00:00:00.000Z" }),
        key: "key",
      }),
    ),
  ).toEqual([ConflictError, "incident_content_fixed"])
  expect(saved).toEqual([])
})
