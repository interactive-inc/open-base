import {
  alcoholCheckSchema,
  type AlcoholCheck,
} from "@open-base/core/safety/driving/domain/driving-command"
import { AlcoholCheckEntity } from "@open-base/core/safety/driving/domain/entities/alcohol-check.entity"
import type { AlcoholCheckRepository } from "@open-base/core/safety/driving/infrastructure/repositories/alcohol-check.repository"
import type { AlcoholDetectorRepository } from "@open-base/core/safety/driving/infrastructure/repositories/alcohol-detector.repository"

type Context = Readonly<{
  checks: Pick<AlcoholCheckRepository, "load" | "requireRevision" | "save">
  detectors: Pick<AlcoholDetectorRepository, "readState">
}>

/** 合成側がCompanyの名簿と社用車の台帳の公開操作から用意する。 */
export type AlcoholCheckPreparation = Readonly<{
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
 * 酒気帯びの有無の確認の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。運転者と確認した人、
 * 車両を保存と同じバッチで確かめ、読んだ版が保存の時にも最新であることを確かめる。検知器は版を消さないので、台帳にある
 * ことを読んで確かめ、triggerも同じ条件を確かめる。
 */
export async function recordAlcoholCheck(
  c: Context,
  input: AlcoholCheck,
  key: string,
  preparation: AlcoholCheckPreparation,
) {
  const command = alcoholCheckSchema.parse(input)
  const { replay, state } = await c.checks.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  if ((state?.revision ?? 0) !== command.expected_revision) return "catalog_write_conflict"
  const detector = command.detector
    ? await c.detectors.readState(command.detector.detector_id)
    : null
  const check = AlcoholCheckEntity.change(state?.check ?? null, command, {
    today: preparation.today,
    now: preparation.now,
    detector: detector?.detector ?? null,
  })
  if (typeof check === "string") return check
  const employees = await preparation.checkEmployees([
    ...new Set([command.driver_employee_id, command.checker_employee_id]),
  ])
  if (typeof employees === "string") return employees
  const vehicle = await preparation.checkVehicle(command.vehicle_id)
  if (typeof vehicle === "string") return vehicle
  const references = [...employees, ...vehicle]
  if (state) references.push(c.checks.requireRevision(command.id, state.revision))
  return c.checks.save(check, key, references)
}
