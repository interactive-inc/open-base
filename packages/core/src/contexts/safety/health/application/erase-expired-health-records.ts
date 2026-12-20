import {
  healthErasureCommandSchema,
  type HealthErasureCommand,
} from "@open-base/core/safety/health/domain/health-command"
import { healthRetainUntil } from "@open-base/core/safety/health/domain/values/health-retention.value"
import type { HealthErasureRepository } from "@open-base/core/safety/health/infrastructure/repositories/health-erasure.repository"

type Context = Readonly<{ erasures: Pick<HealthErasureRepository, "readCandidates" | "erase"> }>

/**
 * 消去の結果。消した記録の数と、保存の期間の中にあって残した記録の数と、そのうち最も遅い保存の最後の日。期間の定めの
 * 無い記録は従業員を指さないので数えない。記録の識別子と中身は返さない。
 */
export type HealthErasureResult = Readonly<{
  erased: number
  retained: number
  retained_until: string | null
}>

/**
 * 個人情報の請求の対応から引き渡された消去を行う。従業員の健康の記録のうち、保存の最後の日を過ぎた記録だけを消し、
 * 期間の中の記録は残して数と最後の日を返す。人の本人の要求だけを受ける。消去の行はtriggerでも期間を確かめる。
 */
export async function eraseExpiredHealthRecords(
  c: Context,
  input: HealthErasureCommand,
  context: Readonly<{ today: string; decidedByHuman: boolean }>,
): Promise<HealthErasureResult | "health_human_required" | "catalog_write_conflict"> {
  const command = healthErasureCommandSchema.parse(input)
  if (!context.decidedByHuman) return "health_human_required"
  const candidates = await c.erasures.readCandidates(command.employee_id)
  const expired = []
  const retained: string[] = []
  for (const candidate of candidates) {
    const until = healthRetainUntil(candidate.type, candidate.lastRecordedOn)
    if (until === null) continue
    if (context.today > until) expired.push({ ...candidate, retainUntil: until })
    else retained.push(until)
  }
  if (expired.length > 0) {
    const erased = await c.erasures.erase(expired, {
      employeeId: command.employee_id,
      privacyActionId: command.privacy_action_id,
      today: context.today,
    })
    if (typeof erased === "string") return erased
  }
  return {
    erased: expired.length,
    retained: retained.length,
    retained_until: retained.length ? retained.reduce((a, b) => (a > b ? a : b)) : null,
  }
}
