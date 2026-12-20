import {
  HEALTH_RECORD_SCOPES,
  healthRecordSchema,
  type HealthRecord,
  type HealthScope,
} from "@open-base/core/safety/health/domain/health-command"
import { HealthRecordEntity } from "@open-base/core/safety/health/domain/entities/health-record.entity"
import type { HealthRecordRepository } from "@open-base/core/safety/health/infrastructure/repositories/health-record.repository"

type Context = Readonly<{
  records: Pick<
    HealthRecordRepository,
    "load" | "readState" | "hasOpenRound" | "requireOpenRound" | "requireRevision" | "save"
  >
}>

/** 合成側が担当者の判定、Companyの名簿、勤務の記録の公開操作から用意する。 */
export type HealthRecordPreparation = Readonly<{
  today: string
  /** 要求が人の本人から来たか。人の代理のAI、自律のAI、他のサービスは false。 */
  decidedByHuman: boolean
  /** 担当者の判定（`resolveHealthHandler`）が返した受け持つ範囲。 */
  scopes: ReadonlySet<HealthScope>
  /**
   * 記録の従業員がCompanyの名簿にいることを確かめ、保存と同じバッチで同じ条件を確かめる文を返す。退職した人の記録も
   * 残すので、在籍は求めない。
   */
  checkEmployee: (
    employeeId: string,
  ) => Promise<readonly D1PreparedStatement[] | "employee_not_found">
  /**
   * 労働時間の状況として参照する勤務の記録の識別子が、その従業員の記録を指すことを勤務の公開操作で確かめ、同じバッチで
   * 確かめる文を返す。時間は受け取らない。
   */
  checkWorkingTime: (
    employeeId: string,
    recordIds: readonly string[],
  ) => Promise<readonly D1PreparedStatement[] | "working_time_not_found">
}>

/**
 * 担当者が健康の記録の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。受け持たない範囲の
 * 記録と無い記録は同じく見つからないとし、読んだ版が保存の時にも最新であることを同じバッチで確かめる。ストレスチェック
 * の個人の結果は、取り消していない実施の記録を指すことを同じバッチでも確かめる。理由、異常の所見の有無、意見、措置を
 * 暗号化できないか前の版を開けなければ、書かずに `health_record_content_unavailable` を返す。
 */
export async function recordHealthRecord(
  c: Context,
  input: HealthRecord,
  key: string,
  preparation: HealthRecordPreparation,
) {
  const command = healthRecordSchema.parse(input)
  if (!preparation.decidedByHuman) return "health_human_handler_required"
  if (!preparation.scopes.has(HEALTH_RECORD_SCOPES[command.type])) return "health_record_not_found"
  const replay = await c.records.load(command.id, key)
  if (replay instanceof Error) return "health_record_content_unavailable"
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  const state = await c.records.readState(command.id)
  if (state instanceof Error) return "health_record_content_unavailable"
  if (command.expected_revision > 0 && !state) return "health_record_not_found"
  if ((state?.revision ?? 0) !== command.expected_revision) return "catalog_write_conflict"
  const roundId = command.type === "stress_check_result" ? command.round_id : null
  const roundExists = roundId === null ? true : await c.records.hasOpenRound(roundId)
  const record = HealthRecordEntity.change(state, command, {
    today: preparation.today,
    decidedByHuman: preparation.decidedByHuman,
    roundExists,
  })
  if (typeof record === "string") return record
  const references: D1PreparedStatement[] = [
    c.records.requireRevision(command.id, state?.revision ?? 0),
  ]
  if (roundId !== null) references.push(c.records.requireOpenRound(roundId))
  if (command.type !== "stress_check_round") {
    const employee = await preparation.checkEmployee(command.employee_id)
    if (typeof employee === "string") return employee
    references.push(...employee)
  }
  if (command.type === "interview" && command.working_time) {
    const workingTime = await preparation.checkWorkingTime(
      command.employee_id,
      command.working_time.record_ids,
    )
    if (typeof workingTime === "string") return workingTime
    references.push(...workingTime)
  }
  return c.records.save(record, key, references)
}
