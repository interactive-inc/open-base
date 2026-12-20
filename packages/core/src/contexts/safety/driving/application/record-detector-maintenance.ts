import {
  detectorMaintenanceSchema,
  type DetectorMaintenance,
} from "@open-base/core/safety/driving/domain/driving-command"
import { DetectorMaintenanceEntity } from "@open-base/core/safety/driving/domain/entities/detector-maintenance.entity"
import type { AlcoholDetectorRepository } from "@open-base/core/safety/driving/infrastructure/repositories/alcohol-detector.repository"
import type { DetectorMaintenanceRepository } from "@open-base/core/safety/driving/infrastructure/repositories/detector-maintenance.repository"

type Context = Readonly<{
  detectors: Pick<AlcoholDetectorRepository, "readState">
  maintenances: Pick<DetectorMaintenanceRepository, "load" | "requireRevision" | "save">
}>

/** 合成側がCompanyの名簿と社用車の台帳の公開操作から用意する。 */
export type DetectorMaintenancePreparation = Readonly<{
  today: string
  /**
   * 従業員がCompanyの名簿にいることを確かめ、保存と同じバッチで同じ条件を確かめる文を返す。在籍を求めるかは合成側が
   * 決める。
   */
  checkEmployees: (
    employeeIds: readonly string[],
  ) => Promise<readonly D1PreparedStatement[] | "employee_not_found">
}>

/**
 * 検知器の点検と手入れの版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。行った従業員を保存と
 * 同じバッチで確かめ、読んだ版が保存の時にも最新であることを確かめる。検知器は台帳にあることを読んで確かめる。
 */
export async function recordDetectorMaintenance(
  c: Context,
  input: DetectorMaintenance,
  key: string,
  preparation: DetectorMaintenancePreparation,
) {
  const command = detectorMaintenanceSchema.parse(input)
  const { replay, state } = await c.maintenances.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  if ((state?.revision ?? 0) !== command.expected_revision) return "catalog_write_conflict"
  const detector = await c.detectors.readState(command.detector_id)
  const maintenance = DetectorMaintenanceEntity.change(state?.maintenance ?? null, command, {
    today: preparation.today,
    detector: detector?.detector ?? null,
  })
  if (typeof maintenance === "string") return maintenance
  const employees = await preparation.checkEmployees([command.performer_employee_id])
  if (typeof employees === "string") return employees
  const references = [...employees]
  if (state) references.push(c.maintenances.requireRevision(command.id, state.revision))
  return c.maintenances.save(maintenance, key, references)
}
