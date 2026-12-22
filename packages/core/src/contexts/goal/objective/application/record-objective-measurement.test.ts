import { ConflictError } from "@open-base/core/lib/errors"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import { ObjectiveMeasurementRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective-measurement.repository"
import { ObjectiveIndicatorRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective-indicator.repository"
import { ObjectiveRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective.repository"
import { type ObjectiveMeasurementCommand } from "@open-base/core/goal/objective/domain/values/objective-measurement.value"
import { expect, test } from "vitest"
import { RecordObjectiveMeasurement } from "@open-base/core/goal/objective/application/record-objective-measurement"
import type { ObjectiveIndicatorSnapshot } from "@open-base/core/goal/objective/domain/entities/objective-indicator.entity"
import type {
  ObjectiveMeasurementEntity,
  ObjectiveMeasurementSnapshot,
} from "@open-base/core/goal/objective/domain/entities/objective-measurement.entity"
import type { ObjectiveSnapshot } from "@open-base/core/goal/objective/domain/entities/objective.entity"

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
const guard = fakeWriteEffect({ name: "guard" })

function fake(state: {
  replay?: { snapshot: ObjectiveMeasurementSnapshot; revision: number }
  objective?: ObjectiveSnapshot
}) {
  const saved: Array<{ measurement: ObjectiveMeasurementEntity; references: readonly unknown[] }> =
    []
  const context = {
    measurementsRepository: repositoryFake(ObjectiveMeasurementRepository, {
      load: async () => ({ replay: state.replay ?? null, latest: null }),
      save: async (
        measurement: ObjectiveMeasurementEntity,
        _key: string,
        references: readonly object[],
      ) => {
        saved.push({ measurement, references })
        return { id: measurement.id, revision: 1 }
      },
    }),
    indicatorsRepository: repositoryFake(ObjectiveIndicatorRepository, {
      definition: async () => ({ indicator, latestRevision: 1 }),
    }),
    objectivesRepository: repositoryFake(ObjectiveRepository, {
      latest: async () => ({ revision: 1, snapshot: state.objective ?? objective }),
      requireVisible: () => guard,
    }),
  }
  return { context, saved }
}

const member = {
  today: "2027-05-10",
  viewer: { employeeId: crypto.randomUUID(), organizationUnitId: unit },
}

test("担当の組織を範囲に含めた目標は、その組織の人が実績値を記録でき、閲覧を同じバッチで確かめる", async () => {
  const { context, saved } = fake({})
  expect(
    await new RecordObjectiveMeasurement(unitContext, { ...context, ...member }).execute({
      ...command,
      key: "key",
    }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(saved[0]?.references).toEqual([guard])
  expect({
    id: saved[0]?.measurement.id,
    expected_revision: saved[0]?.measurement.baseRevision,
    indicator_id: saved[0]?.measurement.indicatorId,
    indicator_revision: saved[0]?.measurement.indicatorRevision,
    measured_on: saved[0]?.measurement.measuredOn,
    value: saved[0]?.measurement.value,
    evidence: saved[0]?.measurement.evidence,
    source: saved[0]?.measurement.source,
    action: saved[0]?.measurement.action,
    objective_id: saved[0]?.measurement.objectiveId,
    recorded_by: saved[0]?.measurement.recordedBy,
    status: saved[0]?.measurement.status,
    reason: saved[0]?.measurement.reason,
  }).toMatchObject({
    objective_id: objective.id,
    recorded_by: member.viewer.employeeId,
  })
  const outsider = {
    ...member,
    viewer: { ...member.viewer, organizationUnitId: crypto.randomUUID() },
  }
  expect(
    await new RecordObjectiveMeasurement(unitContext, {
      ...context,
      ...outsider,
    }).execute({
      ...command,
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "objective_unavailable" })
  const closed = fake({ objective: { ...objective, status: "closed" } })
  expect(
    await new RecordObjectiveMeasurement(unitContext, {
      ...closed.context,
      ...member,
    }).execute({
      ...command,
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "objective_finalized" })
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する", async () => {
  const stored = {
    ...command,
    objective_id: objective.id,
    recorded_by: member.viewer.employeeId,
    status: "recorded" as const,
  }
  const { context, saved } = fake({ replay: { snapshot: stored, revision: 1 } })
  expect(
    await new RecordObjectiveMeasurement(unitContext, { ...context, ...member }).execute({
      ...command,
      key: "key",
    }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(
    await new RecordObjectiveMeasurement(unitContext, { ...context, ...member }).execute({
      ...command,
      value: "25.0",
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "idempotency_key_reused" })
  expect(saved).toEqual([])
})
