import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { ObjectiveMeasurementRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective-measurement.repository"
import { ObjectiveRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective.repository"
import { expect, test } from "vitest"
import { DeleteObjectiveMeasurement } from "@open-base/core/goal/objective/application/delete-objective-measurement"
import { ObjectiveChangeValue } from "@open-base/core/goal/objective/domain/values/objective-change.value"
import { ObjectiveEntity } from "@open-base/core/goal/objective/domain/entities/objective.entity"
import { ObjectiveMeasurementEntity } from "@open-base/core/goal/objective/domain/entities/objective-measurement.entity"
import { ObjectiveMeasurementValue } from "@open-base/core/goal/objective/domain/values/objective-measurement.value"

const owner = crypto.randomUUID()
const recorder = crypto.randomUUID()
const viewer = crypto.randomUUID()
const objective = new ObjectiveEntity({
  version: new ObjectiveChangeValue({
    id: crypto.randomUUID(),
    expected_revision: 0,
    level: "company",
    title: "Promote women into management",
    description: "",
    organization_id: crypto.randomUUID(),
    owner_id: owner,
    starts_on: "2027-04-01",
    ends_on: "2030-03-31",
    parent: null,
    visibility: { organization: false, viewer_ids: [recorder, viewer] },
    action: "register",
  }),
  createdBy: owner,
})
const measurement = new ObjectiveMeasurementEntity({
  version: new ObjectiveMeasurementValue({
    id: crypto.randomUUID(),
    expected_revision: 0,
    indicator_id: crypto.randomUUID(),
    indicator_revision: 1,
    measured_on: "2027-04-30",
    value: "18.5",
    evidence: "Headcount report",
    source: { kind: "manual" },
    action: "record",
  }),
  objectiveId: objective.id,
  recordedBy: recorder,
})

function fake() {
  const deleted: string[] = []
  const context = {
    measurementsRepository: repositoryFake(ObjectiveMeasurementRepository, {
      latest: async () => measurement,
      delete: async (_command: unknown, reader: { employeeId: string }) => {
        deleted.push(reader.employeeId)
        return { id: measurement.id, deleted_revisions: 1 }
      },
    }),
    objectivesRepository: repositoryFake(ObjectiveRepository, {
      latest: async () => objective,
    }),
  }
  return { context, deleted }
}

const as = (employeeId: string) => ({ employeeId, organizationUnitId: null })

test("目標を閲覧できる人は誰でも実績値を消せ、閲覧できない人には無い実績値と返す", async () => {
  const { context, deleted } = fake()
  const command = { id: measurement.id, expected_revision: 1 }
  for (const employee of [recorder, owner, viewer]) {
    expect(
      await new DeleteObjectiveMeasurement(unitContext, context).execute({
        ...command,
        viewer: as(employee),
      }),
    ).toEqual({
      id: measurement.id,
      deleted_revisions: 1,
    })
  }
  expect(
    await new DeleteObjectiveMeasurement(unitContext, context).execute({
      ...command,
      viewer: as(crypto.randomUUID()),
    }),
  ).toMatchObject({ constructor: NotFoundError, code: "objective_measurement_not_found" })
  expect(
    await new DeleteObjectiveMeasurement(unitContext, context).execute({
      ...command,
      expected_revision: 2,
      viewer: as(owner),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "objective_measurement_revision_conflict" })
  expect(deleted).toEqual([recorder, owner, viewer])
})
