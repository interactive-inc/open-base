import {
  committeeSchema,
  type Committee,
} from "@open-base/core/safety/committee/domain/committee-command"
import { CommitteeEntity } from "@open-base/core/safety/committee/domain/entities/committee.entity"
import type { CommitteeRepository } from "@open-base/core/safety/committee/infrastructure/repositories/committee.repository"

type Context = Readonly<{
  committees: Pick<CommitteeRepository, "load" | "requireRevision" | "save">
}>

/** 合成側がCompanyの名簿から用意する。 */
export type CommitteePreparation = Readonly<{
  /**
   * 委員の従業員が今日在籍していることを確かめ、保存と同じバッチで同じ条件を確かめる文を返す。
   */
  checkEmployees: (
    employeeIds: readonly string[],
  ) => Promise<readonly D1PreparedStatement[] | "employee_not_found">
}>

/**
 * 委員会の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。委員の在籍は解散の版を除いて
 * 確かめ、読んだ版が保存の時にも最新であることを同じバッチで確かめる。
 */
export async function saveCommittee(
  c: Context,
  input: Committee,
  key: string,
  preparation: CommitteePreparation,
) {
  const command = committeeSchema.parse(input)
  const { replay, state } = await c.committees.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  if ((state?.revision ?? 0) !== command.expected_revision) return "catalog_write_conflict"
  const committee = CommitteeEntity.change(state?.committee ?? null, command)
  if (typeof committee === "string") return committee
  const references: D1PreparedStatement[] = []
  if (state) references.push(c.committees.requireRevision(command.id, state.revision))
  if (command.status === "active") {
    const employees = await preparation.checkEmployees(
      command.members.map((member) => member.employee_id),
    )
    if (typeof employees === "string") return employees
    references.push(...employees)
  }
  return c.committees.save(committee, key, references)
}
