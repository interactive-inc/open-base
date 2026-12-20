import { expect, test } from "vitest"
import { saveObjectiveMeasurement } from "@open-base/core/goal/objective/application/save-objective-measurement"
import type { ObjectiveIndicatorSnapshot } from "@open-base/core/goal/objective/domain/entities/objective-indicator.entity"
import type {
  ObjectiveMeasurementEntity,
  ObjectiveMeasurementSnapshot,
} from "@open-base/core/goal/objective/domain/entities/objective-measurement.entity"
import type { ObjectiveSnapshot } from "@open-base/core/goal/objective/domain/entities/objective.entity"
import type { ObjectiveMeasurementCommand } from "@open-base/core/goal/objective/domain/objective-command"

const owner = crypto.randomUUID()
const unit = crypto.randomUUID()
const objective: ObjectiveSnapshot = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  level: "organization",
  title: "Reduce overtime",
  description: "",
  organization_id: unit,
  owner_id: owner,
  starts_on: "2027-04-01",
  ends_on: "2028-03-31",
  parent: null,
  visibility: { organization: true, viewer_ids: [] },
  action: "register",
  reason: "Action plan",
  created_by: owner,
  status: "active",
}
const indicator: ObjectiveIndicatorSnapshot = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  objective_id: objective.id,
  name: "Monthly overtime per full-time employee",
  definition: "Overtime and holiday work hours of full-time employees",
  unit: "hours",
  method: "Average over full-time employees at month end",
  scale: 1,
  target: "20.0",
  action: "define",
  reason: "Action plan",
  status: "active",
}
const command: ObjectiveMeasurementCommand = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  indicator_id: indicator.id,
  indicator_revision: 1,
  measured_on: "2027-04-30",
  value: "24.5",
  evidence: "Attendance summary for April",
  source: { kind: "manual" },
  action: "record",
  reason: "Monthly figure",
}
const guard = {} as D1PreparedStatement

function fake(state: {
  replay?: { snapshot: ObjectiveMeasurementSnapshot; revision: number }
  objective?: ObjectiveSnapshot
}) {
  const saved: Array<{ measurement: ObjectiveMeasurementEntity; references: readonly unknown[] }> =
    []
  const context = {
    measurements: {
      load: async () => ({ replay: state.replay ?? null, latest: null }),
      save: async (
        measurement: ObjectiveMeasurementEntity,
        _key: string,
        references: readonly D1PreparedStatement[],
      ) => {
        saved.push({ measurement, references })
        return { id: measurement.snapshot.id, revision: 1 }
      },
    },
    indicators: { definition: async () => ({ indicator, latestRevision: 1 }) },
    objectives: {
      latest: async () => ({ revision: 1, snapshot: state.objective ?? objective }),
      requireVisible: () => guard,
    },
  }
  return { context, saved }
}

const member = {
  today: "2027-05-10",
  viewer: { employeeId: crypto.randomUUID(), organizationUnitId: unit },
}

test("担当の組織を範囲に含めた目標は、その組織の人が実績値を記録でき、閲覧を同じバッチで確かめる", async () => {
  const { context, saved } = fake({})
  expect(await saveObjectiveMeasurement(context, command, "key", member)).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(saved[0]?.references).toEqual([guard])
  expect(saved[0]?.measurement.snapshot).toMatchObject({
    objective_id: objective.id,
    recorded_by: member.viewer.employeeId,
  })
  const outsider = {
    ...member,
    viewer: { ...member.viewer, organizationUnitId: crypto.randomUUID() },
  }
  expect(await saveObjectiveMeasurement(context, command, "key", outsider)).toBe(
    "objective_unavailable",
  )
  const closed = fake({ objective: { ...objective, status: "closed" } })
  expect(await saveObjectiveMeasurement(closed.context, command, "key", member)).toBe(
    "objective_finalized",
  )
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する", async () => {
  const stored = {
    ...command,
    objective_id: objective.id,
    recorded_by: member.viewer.employeeId,
    status: "recorded" as const,
  }
  const { context, saved } = fake({ replay: { snapshot: stored, revision: 1 } })
  expect(await saveObjectiveMeasurement(context, command, "key", member)).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(
    await saveObjectiveMeasurement(context, { ...command, value: "25.0" }, "key", member),
  ).toBe("idempotency_key_reused")
  expect(saved).toEqual([])
})
