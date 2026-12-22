import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { VehicleRepository } from "@open-base/core/asset/vehicle/infrastructure/repositories/vehicle.repository"
import { expect, test } from "vitest"
import { DeleteVehicle } from "@open-base/core/asset/vehicle/application/delete-vehicle"

type Result = Awaited<ReturnType<VehicleRepository["delete"]>>

function fake(result: Result, latestRevision: number | null = command.expected_revision) {
  const calls: unknown[] = []
  return {
    calls,
    context: {
      vehicleRepository: repositoryFake(VehicleRepository, {
        latestRevision: async () => latestRevision,
        delete: async (command: unknown) => {
          calls.push(command)
          return result
        },
      }),
    },
  }
}

const command = { id: crypto.randomUUID(), expected_revision: 2 }
const request = { ...command, isReferenced: false }

test("運転の記録が指していない車両を消す", async () => {
  const deleted = fake({ id: command.id, deleted_revisions: 2 })
  expect(await new DeleteVehicle(unitContext, deleted.context).execute(request)).toEqual({
    id: command.id,
    deleted_revisions: 2,
  })
  expect(deleted.calls).toEqual([command])
})

test("無い車両、古い版、運転の記録が指す車両を符号で分けて断る", async () => {
  for (const [result, constructor, code] of [
    [new NotFoundError("catalog_record_unavailable"), NotFoundError, "vehicle_unavailable"],
    [new ConflictError("catalog_revision_conflict"), ConflictError, "vehicle_revision_conflict"],
    [new ConflictError("reference_unavailable"), ConflictError, "vehicle_referenced"],
  ] as const) {
    expect(
      await new DeleteVehicle(unitContext, fake(result).context).execute(request),
    ).toMatchObject({ constructor, code })
  }
})

test("読んだ版が無いか古いか、参照が残る記録は、削除の文を実行する前に断る", async () => {
  for (const [latestRevision, isReferenced, constructor, code] of [
    [null, true, NotFoundError, "vehicle_unavailable"],
    [9, true, ConflictError, "vehicle_revision_conflict"],
    [command.expected_revision, true, ConflictError, "vehicle_referenced"],
  ] as const) {
    const refused = fake({ id: command.id, deleted_revisions: 1 }, latestRevision)
    expect(
      await new DeleteVehicle(unitContext, refused.context).execute({ ...command, isReferenced }),
    ).toMatchObject({ constructor, code })
    expect(refused.calls).toEqual([])
  }
})
