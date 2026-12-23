import { ConflictError } from "@open-base/core/lib/errors"
import { VehicleChangeValue } from "@open-base/core/asset/vehicle/domain/values/vehicle-change.value"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { VehicleRepository } from "@open-base/core/asset/vehicle/infrastructure/repositories/vehicle.repository"
import { expect, test } from "vitest"
import { RecordVehicle } from "@open-base/core/asset/vehicle/application/record-vehicle"
import { VehicleEntity } from "@open-base/core/asset/vehicle/domain/entities/vehicle.entity"
import {
  today,
  vehicleId,
  vehicleOf,
} from "@open-base/core/asset/vehicle/test/vehicle.test-support"

const entityOf = (fields: ReturnType<typeof vehicleOf>) =>
  new VehicleEntity({ version: new VehicleChangeValue(fields) })

function fake(
  state: { vehicle?: ReturnType<typeof vehicleOf>; replay?: ReturnType<typeof vehicleOf> } = {},
) {
  const saved: VehicleEntity[] = []
  const vehicles = {
    load: async () => ({
      replay: state.replay ? entityOf(state.replay) : null,
      latest: state.vehicle ? entityOf(state.vehicle) : null,
    }),
    save: async (entity: VehicleEntity) => {
      saved.push(entity)
      return { id: entity.id, revision: entity.revision }
    },
  }
  return { context: { vehicleRepository: repositoryFake(VehicleRepository, vehicles) }, saved }
}

test("登録は版を足し、変更は読んだ版の次の版を足す", async () => {
  const first = fake()
  expect(
    await new RecordVehicle(unitContext, first.context).execute({
      ...vehicleOf(),
      key: "key",
      context: { today },
    }),
  ).toEqual({
    id: vehicleId,
    revision: 1,
  })
  expect(first.saved.map((entity) => entity.version.expected_revision)).toEqual([0])
  const next = fake({ vehicle: vehicleOf() })
  expect(
    await new RecordVehicle(unitContext, next.context).execute({
      ...vehicleOf({
        expected_revision: 1,
        inspection_expires_on: "2030-03-31",
        reason: "Renewed.",
      }),
      key: "key",
      context: { today },
    }),
  ).toEqual({ id: vehicleId, revision: 2 })
  expect(next.saved.map((entity) => entity.version.expected_revision)).toEqual([1])
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。古い版は競合にする", async () => {
  expect(
    await new RecordVehicle(unitContext, fake({ replay: vehicleOf() }).context).execute({
      ...vehicleOf(),
      key: "key",
      context: {
        today,
      },
    }),
  ).toEqual({
    id: vehicleId,
    revision: 1,
  })
  expect(
    await new RecordVehicle(unitContext, fake({ replay: vehicleOf() }).context).execute({
      ...vehicleOf({ name: "Other" }),
      key: "key",
      context: {
        today,
      },
    }),
  ).toMatchObject({ constructor: ConflictError, code: "idempotency_key_reused" })
  expect(
    await new RecordVehicle(unitContext, fake({ vehicle: vehicleOf() }).context).execute({
      ...vehicleOf(),
      key: "key",
      context: {
        today,
      },
    }),
  ).toMatchObject({ constructor: ConflictError, code: "catalog_write_conflict" })
})
