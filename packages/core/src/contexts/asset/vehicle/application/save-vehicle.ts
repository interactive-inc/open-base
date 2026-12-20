import { vehicleSchema, type Vehicle } from "@open-base/core/asset/vehicle/domain/vehicle-command"
import { VehicleEntity } from "@open-base/core/asset/vehicle/domain/entities/vehicle.entity"
import type { VehicleRepository } from "@open-base/core/asset/vehicle/infrastructure/repositories/vehicle.repository"

type Context = Readonly<{
  vehicles: Pick<VehicleRepository, "load" | "requireRevision" | "save">
}>

/**
 * 社用車の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。読んだ版が保存の時にも最新で
 * あることを同じバッチで確かめる。手放していない車両どうしで登録番号が重なれば、triggerが拒否して競合になる。
 */
export async function saveVehicle(
  c: Context,
  input: Vehicle,
  key: string,
  context: Readonly<{ today: string }>,
) {
  const command = vehicleSchema.parse(input)
  const { replay, state } = await c.vehicles.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  if ((state?.revision ?? 0) !== command.expected_revision) return "catalog_write_conflict"
  const vehicle = VehicleEntity.change(state?.vehicle ?? null, command, context)
  if (typeof vehicle === "string") return vehicle
  const references: D1PreparedStatement[] = []
  if (state) references.push(c.vehicles.requireRevision(command.id, state.revision))
  return c.vehicles.save(vehicle, key, references)
}
