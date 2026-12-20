import {
  drivingManagerSchema,
  type DrivingManager,
} from "@open-base/core/safety/driving/domain/driving-command"
import { DrivingManagerEntity } from "@open-base/core/safety/driving/domain/entities/driving-manager.entity"
import type { DrivingManagerRepository } from "@open-base/core/safety/driving/infrastructure/repositories/driving-manager.repository"

type Context = Readonly<{
  managers: Pick<DrivingManagerRepository, "load" | "requireRevision" | "save">
}>

/** 合成側がCompanyの名簿と社用車の台帳の公開操作から用意する。 */
export type DrivingManagerPreparation = Readonly<{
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
 * 安全運転管理者か副安全運転管理者の選任の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。
 * 最初の版で従業員を確かめ、読んだ版が保存の時にも最新であることを同じバッチで確かめる。要件と台数は判定しない。
 */
export async function saveDrivingManager(
  c: Context,
  input: DrivingManager,
  key: string,
  preparation: DrivingManagerPreparation,
) {
  const command = drivingManagerSchema.parse(input)
  const { replay, state } = await c.managers.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  if ((state?.revision ?? 0) !== command.expected_revision) return "catalog_write_conflict"
  const manager = DrivingManagerEntity.change(state?.manager ?? null, command, {
    today: preparation.today,
  })
  if (typeof manager === "string") return manager
  const references: D1PreparedStatement[] = []
  if (state) references.push(c.managers.requireRevision(command.id, state.revision))
  else {
    const employees = await preparation.checkEmployees([command.employee_id])
    if (typeof employees === "string") return employees
    references.push(...employees)
  }
  return c.managers.save(manager, key, references)
}
