import { expect, test } from "vitest"
import { saveIncident } from "@open-base/core/compliance/incident/application/save-incident"
import { stateOf } from "@open-base/core/compliance/incident/application/application.test-support"
import type { IncidentEntity } from "@open-base/core/compliance/incident/domain/entities/incident.entity"
import type { IncidentCommand } from "@open-base/core/compliance/incident/domain/incident-command"
import {
  employeeId,
  incidentOf,
  nextOf,
  now,
} from "@open-base/core/compliance/incident/domain/incident.test-support"

function fake(
  state: {
    latest?: IncidentCommand
    replay?: { snapshot: IncidentCommand; revision: number }
  } = {},
) {
  const saved: IncidentEntity[] = []
  const checks: string[] = []
  const context = {
    incidents: {
      load: async () => ({
        replay: state.replay ?? null,
        state: state.latest ? stateOf(state.latest) : null,
      }),
      save: async (incident: IncidentEntity) => {
        saved.push(incident)
        return { id: incident.snapshot.id, revision: incident.snapshot.expected_revision + 1 }
      },
    },
  }
  const preparation = {
    now,
    checkDiscoverer: async () => {
      checks.push("discoverer")
      return null
    },
    checkAssignee: async (id: string) => {
      checks.push(`assignee:${id}`)
      return id === employeeId ? null : ("incident_assignee_not_found" as const)
    },
  }
  return { context, preparation, saved, checks }
}

test("最初の版で発見者を、担当者を替える版で担当者を確かめて保存する", async () => {
  const first = incidentOf({ assignee_employee_id: employeeId })
  const created = fake()
  expect(await saveIncident(created.context, first, "key", created.preparation)).toEqual({
    id: first.id,
    revision: 1,
  })
  expect(created.checks).toEqual(["discoverer", `assignee:${employeeId}`])
  const same = fake({ latest: first })
  await saveIncident(same.context, nextOf(first, { status: "closed" }), "key", same.preparation)
  expect(same.checks).toEqual([])
  const other = "ffffffff-ffff-4fff-8fff-ffffffffffff"
  const changed = fake({ latest: first })
  expect(
    await saveIncident(
      changed.context,
      nextOf(first, { assignee_employee_id: other }),
      "key",
      changed.preparation,
    ),
  ).toBe("incident_assignee_not_found")
  expect(changed.saved).toEqual([])
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する", async () => {
  const first = incidentOf()
  const { context, preparation, saved } = fake({ replay: { snapshot: first, revision: 1 } })
  expect(await saveIncident(context, first, "key", preparation)).toEqual({
    id: first.id,
    revision: 1,
  })
  expect(await saveIncident(context, { ...first, title: "Other" }, "key", preparation)).toBe(
    "idempotency_key_reused",
  )
  expect(saved).toEqual([])
})

test("発見した日時を変える版は保存しない", async () => {
  const first = incidentOf()
  const { context, preparation, saved } = fake({ latest: first })
  expect(
    await saveIncident(
      context,
      nextOf(first, { discovered_at: "2027-04-09T00:00:00.000Z" }),
      "key",
      preparation,
    ),
  ).toBe("incident_content_fixed")
  expect(saved).toEqual([])
})
