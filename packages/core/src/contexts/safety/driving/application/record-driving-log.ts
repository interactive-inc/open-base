import {
  drivingLogSchema,
  type DrivingLog,
} from "@open-base/core/safety/driving/domain/driving-command"
import { DrivingLogEntity } from "@open-base/core/safety/driving/domain/entities/driving-log.entity"
import type { DrivingLogRepository } from "@open-base/core/safety/driving/infrastructure/repositories/driving-log.repository"

type Context = Readonly<{
  logs: Pick<DrivingLogRepository, "load" | "requireRevision" | "save">
}>

/** 合成側がCompanyの名簿と社用車の台帳の公開操作から用意する。 */
export type DrivingLogPreparation = Readonly<{
  today: string
  now: Date
  /**
   * 従業員がCompanyの名簿にいることを確かめ、保存と同じバッチで同じ条件を確かめる文を返す。在籍を求めるかは合成側が
   * 決める。
   */
  checkEmployees: (
    employeeIds: readonly string[],
  ) => Promise<readonly D1PreparedStatement[] | "employee_not_found">
  /**
   * 車両が社用車の台帳にあることを確かめ、保存と同じバッチで同じ条件を確かめる文を返す。社用車の
   * `interface/queries/require-registered-vehicle` を使う。
   */
  checkVehicle: (vehicleId: string) => Promise<readonly D1PreparedStatement[] | "vehicle_not_found">
}>

/**
 * 運転の日誌の一件の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。運転者と車両を保存と同じ
 * バッチで確かめ、読んだ版が保存の時にも最新であることを確かめる。
 */
export async function recordDrivingLog(
  c: Context,
  input: DrivingLog,
  key: string,
  preparation: DrivingLogPreparation,
) {
  const command = drivingLogSchema.parse(input)
  const { replay, state } = await c.logs.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  if ((state?.revision ?? 0) !== command.expected_revision) return "catalog_write_conflict"
  const log = DrivingLogEntity.change(state?.log ?? null, command, {
    today: preparation.today,
    now: preparation.now,
  })
  if (typeof log === "string") return log
  const employees = await preparation.checkEmployees([command.driver_employee_id])
  if (typeof employees === "string") return employees
  const vehicle = await preparation.checkVehicle(command.vehicle_id)
  if (typeof vehicle === "string") return vehicle
  const references = [...employees, ...vehicle]
  if (state) references.push(c.logs.requireRevision(command.id, state.revision))
  return c.logs.save(log, key, references)
}
