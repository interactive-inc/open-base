import { ConflictError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { ObjectiveMeasurementRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective-measurement.repository"
import { ObjectiveIndicatorRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective-indicator.repository"
import { ObjectiveRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective.repository"
import { ObjectiveMeasurementValue } from "@open-base/core/goal/objective/domain/values/objective-measurement.value"
import { expect, test } from "vitest"
import { RecordObjectiveMeasurement } from "@open-base/core/goal/objective/application/record-objective-measurement"
import { ObjectiveIndicatorValue } from "@open-base/core/goal/objective/domain/values/objective-indicator.value"
import { ObjectiveIndicatorEntity } from "@open-base/core/goal/objective/domain/entities/objective-indicator.entity"
import { ObjectiveMeasurementEntity } from "@open-base/core/goal/objective/domain/entities/objective-measurement.entity"
import { ObjectiveChangeValue } from "@open-base/core/goal/objective/domain/values/objective-change.value"
import { ObjectiveEntity } from "@open-base/core/goal/objective/domain/entities/objective.entity"

const owner = crypto.randomUUID()
const unit = crypto.randomUUID()
const objective = new ObjectiveEntity({
  version: new ObjectiveChangeValue({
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
  }),
  createdBy: owner,
})
const indicator = new ObjectiveIndicatorEntity({
  version: new ObjectiveIndicatorValue({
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
  }),
})
const command: ConstructorParameters<typeof ObjectiveMeasurementValue>[0] = {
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

function fake(state: { replay?: ObjectiveMeasurementEntity; objective?: ObjectiveEntity }) {
  const saved: Array<{ measurement: ObjectiveMeasurementEntity; viewer: unknown }> = []
  const context = {
    measurementsRepository: repositoryFake(ObjectiveMeasurementRepository, {
      load: async () => ({ replay: state.replay ?? null, latest: null }),
      save: async (measurement: ObjectiveMeasurementEntity, _key: string, viewer: unknown) => {
        saved.push({ measurement, viewer })
        return { id: measurement.id, revision: 1 }
      },
    }),
    indicatorsRepository: repositoryFake(ObjectiveIndicatorRepository, {
      definition: async () => ({ indicator, latestRevision: 1 }),
    }),
    objectivesRepository: repositoryFake(ObjectiveRepository, {
      latest: async () => state.objective ?? objective,
    }),
  }
  return { context, saved }
}

const closedObjective = new ObjectiveEntity({
  version: new ObjectiveChangeValue({ ...objective.version, action: "close" }),
  createdBy: owner,
})

const member = {
  today: "2027-05-10",
  viewer: { employeeId: crypto.randomUUID(), organizationUnitId: unit },
}

test("担当の組織を範囲に含めた目標は、その組織の人が実績値を記録でき、記録する人を保存に渡す", async () => {
  const { context, saved } = fake({})
  expect(
    await new RecordObjectiveMeasurement(unitContext, context).execute({
      ...member,
      ...command,
      key: "key",
    }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(saved[0]?.viewer).toEqual(member.viewer)
  expect(saved[0]?.measurement).toMatchObject({
    objectiveId: objective.id,
    recordedBy: member.viewer.employeeId,
  })
  const outsider = {
    ...member,
    viewer: { ...member.viewer, organizationUnitId: crypto.randomUUID() },
  }
  expect(
    await new RecordObjectiveMeasurement(unitContext, context).execute({
      ...outsider,
      ...command,
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "objective_unavailable" })
  const closed = fake({ objective: closedObjective })
  expect(
    await new RecordObjectiveMeasurement(unitContext, closed.context).execute({
      ...member,
      ...command,
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "objective_finalized" })
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する", async () => {
  const stored = new ObjectiveMeasurementEntity({
    version: new ObjectiveMeasurementValue(command),
    objectiveId: objective.id,
    recordedBy: member.viewer.employeeId,
  })
  const { context, saved } = fake({
    replay: stored,
    objective: closedObjective,
  })
  expect(
    await new RecordObjectiveMeasurement(unitContext, context).execute({
      ...member,
      ...command,
      key: "key",
    }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(
    await new RecordObjectiveMeasurement(unitContext, context).execute({
      ...member,
      ...command,
      value: "25.0",
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "idempotency_key_reused" })
  expect(saved).toEqual([])
})
