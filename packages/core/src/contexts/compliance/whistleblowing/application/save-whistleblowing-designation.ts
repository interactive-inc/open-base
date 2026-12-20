import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import {
  whistleblowingDesignationSchema,
  type WhistleblowingDesignation,
} from "@open-base/core/compliance/whistleblowing/domain/whistleblowing-command"
import { WhistleblowingDesignationEntity } from "@open-base/core/compliance/whistleblowing/domain/entities/whistleblowing-designation.entity"
import type { WhistleblowingDesignationRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-designation.repository"

type Context = Readonly<{
  designations: Pick<
    WhistleblowingDesignationRepository,
    "load" | "hasOpenFor" | "requireRevision" | "save"
  >
}>

/** 合成側がCompanyの名簿、Systemの承認、要求の主体から用意する。 */
export type WhistleblowingDesignationPreparation = Readonly<{
  today: string
  /** 要求した人の従業員。受諾は指定された本人に限る。 */
  actorEmployeeId: string
  /** 要求が人の本人から来たか。人の代理のAI、自律のAI、他のサービスは false。 */
  decidedByHuman: boolean
  /**
   * 指定する従業員が今日在籍しアカウントと結び付いていることを確かめ、保存と同じバッチで同じ条件を確かめる文を返す。
   */
  checkEmployee: (
    employeeId: string,
  ) => Promise<readonly D1PreparedStatement[] | "employee_not_found">
  /** 申請番号の承認を、案を書いた版を記録した人とその時刻で確かめる。 */
  authorize: (
    number: number,
    author: string,
    submittedAt: string,
  ) => Promise<{ approval: ApprovedSubmission; guard: D1PreparedStatement }>
}>

/**
 * 担当者の指定の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。同じ従業員に終わって
 * いない指定は一つだけ。指定と解除は、案を書いた版をその版を記録した人が申請し、本人とも代理とも異なる人が承認した
 * ことを合成側で確かめ、同じバッチで照合する。案と指定と受諾では、指定する従業員の在籍を確かめる。
 */
export async function saveWhistleblowingDesignation(
  c: Context,
  input: WhistleblowingDesignation,
  key: string,
  preparation: WhistleblowingDesignationPreparation,
) {
  const command = whistleblowingDesignationSchema.parse(input)
  const { replay, state } = await c.designations.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  if ((state?.revision ?? 0) !== command.expected_revision) return "catalog_write_conflict"
  if (!state && (await c.designations.hasOpenFor(command.employee_id)))
    return "whistleblowing_designation_open"
  const change = command.change
  const applicationNumber =
    change.type === "designated" || change.type === "released" ? change.application_number : null
  const authorization =
    state && applicationNumber !== null
      ? await preparation.authorize(applicationNumber, state.actorAccountId, state.recordedAt)
      : null
  const designation = WhistleblowingDesignationEntity.change(state, command, {
    today: preparation.today,
    actorEmployeeId: preparation.actorEmployeeId,
    decidedByHuman: preparation.decidedByHuman,
    approval: authorization?.approval ?? null,
  })
  if (typeof designation === "string") return designation
  const references: D1PreparedStatement[] = []
  if (state) references.push(c.designations.requireRevision(command.id, state.revision))
  if (authorization) references.push(authorization.guard)
  if (["proposed", "designated", "acknowledged"].includes(change.type)) {
    const employee = await preparation.checkEmployee(command.employee_id)
    if (typeof employee === "string") return employee
    references.push(...employee)
  }
  return c.designations.save(designation, key, references)
}
