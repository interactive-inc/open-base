import {
  accidentSchema,
  type Accident,
} from "@open-base/core/safety/accident/domain/accident-command"
import { AccidentEntity } from "@open-base/core/safety/accident/domain/entities/accident.entity"
import type { AccidentRepository } from "@open-base/core/safety/accident/infrastructure/repositories/accident.repository"

type Context = Readonly<{
  accidents: Pick<AccidentRepository, "load" | "requireRevision" | "save">
}>

/** 合成側がCompanyの名簿から用意する。 */
export type AccidentPreparation = Readonly<{
  today: string
  /**
   * 被災した従業員がCompanyの名簿にいることを確かめ、保存と同じバッチで同じ条件を確かめる文を返す。退職した人の記録も
   * 残すので、在籍は求めない。
   */
  checkEmployee: (
    employeeId: string,
  ) => Promise<readonly D1PreparedStatement[] | "employee_not_found">
}>

/**
 * 労働災害の記録の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。最初の版で従業員を確かめ、
 * 読んだ版が保存の時にも最新であることを同じバッチで確かめる。
 */
export async function saveAccident(
  c: Context,
  input: Accident,
  key: string,
  preparation: AccidentPreparation,
) {
  const command = accidentSchema.parse(input)
  const { replay, state } = await c.accidents.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  if ((state?.revision ?? 0) !== command.expected_revision) return "catalog_write_conflict"
  const accident = AccidentEntity.change(state?.accident ?? null, command, {
    today: preparation.today,
  })
  if (typeof accident === "string") return accident
  const references: D1PreparedStatement[] = []
  if (state) references.push(c.accidents.requireRevision(command.id, state.revision))
  else {
    const employee = await preparation.checkEmployee(command.employee_id)
    if (typeof employee === "string") return employee
    references.push(...employee)
  }
  return c.accidents.save(accident, key, references)
}
