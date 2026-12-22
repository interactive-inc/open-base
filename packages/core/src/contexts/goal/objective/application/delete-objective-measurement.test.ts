import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { ObjectiveMeasurementRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective-measurement.repository"
import { ObjectiveRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective.repository"
import { expect, test } from "vitest"
import { DeleteObjectiveMeasurement } from "@open-base/core/goal/objective/application/delete-objective-measurement"
import type { ObjectiveSnapshot } from "@open-base/core/goal/objective/domain/entities/objective.entity"
import type { ObjectiveMeasurementSnapshot } from "@open-base/core/goal/objective/domain/entities/objective-measurement.entity"

const owner = crypto.randomUUID()
const recorder = crypto.randomUUID()
const viewer = crypto.randomUUID()
const objective: ObjectiveSnapshot = {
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
  created_by: owner,
  status: "active",
}
const measurement: ObjectiveMeasurementSnapshot = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  indicator_id: crypto.randomUUID(),
  indicator_revision: 1,
  measured_on: "2027-04-30",
  value: "18.5",
  evidence: "Headcount report",
  source: { kind: "manual" },
  action: "record",
  objective_id: objective.id,
  recorded_by: recorder,
  status: "recorded",
}

function fake() {
  const deleted: string[] = []
  const context = {
    measurementsRepository: repositoryFake(ObjectiveMeasurementRepository, {
      latest: async () => ({ revision: 1, snapshot: measurement }),
      delete: async (_command: unknown, employeeId: string) => {
        deleted.push(employeeId)
        return { id: measurement.id, deleted_revisions: 1 }
      },
    }),
    objectivesRepository: repositoryFake(ObjectiveRepository, {
      latest: async () => ({ revision: 1, snapshot: objective }),
    }),
  }
  return { context, deleted }
}

const as = (employeeId: string) => ({ employeeId, organizationUnitId: null })

test("記録した人と目標の管理者は実績値を消せ、他の閲覧者は消せない", async () => {
  const { context, deleted } = fake()
  const command = { id: measurement.id, expected_revision: 1 }
  for (const employee of [recorder, owner])
    expect(
      await new DeleteObjectiveMeasurement(unitContext, context).execute({
        ...command,
        viewer: as(employee),
      }),
    ).toEqual({
      id: measurement.id,
      deleted_revisions: 1,
    })
  expect(
    await new DeleteObjectiveMeasurement(unitContext, context).execute({
      ...command,
      viewer: as(viewer),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "objective_manager_required" })
  expect(
    await new DeleteObjectiveMeasurement(unitContext, context).execute({
      ...command,
      viewer: as(crypto.randomUUID()),
    }),
  ).toMatchObject({ constructor: NotFoundError, code: "objective_measurement_unavailable" })
  expect(
    await new DeleteObjectiveMeasurement(unitContext, context).execute({
      ...command,
      expected_revision: 2,
      viewer: as(owner),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "objective_measurement_revision_conflict" })
  expect(deleted).toEqual([recorder, owner])
})
