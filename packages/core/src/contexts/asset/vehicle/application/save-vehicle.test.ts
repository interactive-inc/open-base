import { expect, test } from "vitest"
import { saveVehicle } from "@open-base/core/asset/vehicle/application/save-vehicle"
import type { Vehicle } from "@open-base/core/asset/vehicle/domain/vehicle-command"
import type { VehicleEntity } from "@open-base/core/asset/vehicle/domain/entities/vehicle.entity"
import {
  today,
  vehicleId,
  vehicleOf,
} from "@open-base/core/asset/vehicle/domain/vehicle.test-support"

const guardOf = (name: string) => ({ name }) as unknown as D1PreparedStatement

function fake(state: { vehicle?: Vehicle; replay?: Vehicle } = {}) {
  const saved: Array<readonly D1PreparedStatement[]> = []
  const vehicles = {
    load: async () => ({
      replay: state.replay ? { snapshot: state.replay, revision: 1 } : null,
      state: state.vehicle ? { vehicle: state.vehicle, revision: 1 } : null,
    }),
    requireRevision: (id: string, revision: number) => guardOf(`vehicle:${id}:${revision}`),
    save: async (
      entity: VehicleEntity,
      _key: string,
      references: readonly D1PreparedStatement[],
    ) => {
      saved.push(references)
      return { id: entity.snapshot.id, revision: entity.snapshot.expected_revision + 1 }
    },
  }
  return { context: { vehicles }, saved }
}

test("登録は版を足し、変更は読んだ版を同じバッチで確かめる", async () => {
  const first = fake()
  expect(await saveVehicle(first.context, vehicleOf(), "key", { today })).toEqual({
    id: vehicleId,
    revision: 1,
  })
  expect(first.saved[0]).toEqual([])
  const next = fake({ vehicle: vehicleOf() })
  expect(
    await saveVehicle(
      next.context,
      vehicleOf({ expected_revision: 1, inspection_expires_on: "2030-03-31", reason: "Renewed." }),
      "key",
      { today },
    ),
  ).toEqual({ id: vehicleId, revision: 2 })
  expect(next.saved[0]).toEqual([guardOf(`vehicle:${vehicleId}:1`)])
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。古い版は競合にする", async () => {
  expect(
    await saveVehicle(fake({ replay: vehicleOf() }).context, vehicleOf(), "key", { today }),
  ).toEqual({
    id: vehicleId,
    revision: 1,
  })
  expect(
    await saveVehicle(fake({ replay: vehicleOf() }).context, vehicleOf({ name: "Other" }), "key", {
      today,
    }),
  ).toBe("idempotency_key_reused")
  expect(
    await saveVehicle(fake({ vehicle: vehicleOf() }).context, vehicleOf(), "key", { today }),
  ).toBe("catalog_write_conflict")
})
