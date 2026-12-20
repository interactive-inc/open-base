import type { HealthRecordResealAdapter } from "@open-base/core/safety/health/infrastructure/adapters/health-record-reseal.adapter"
import type { HealthAccessEventRepository } from "@open-base/core/safety/health/infrastructure/repositories/health-access-event.repository"
import { isResealInput, type ResealResult } from "@open-base/core/lib/d1/reseal-sealed-rows"
import { UnavailableError, ValidationError } from "@open-base/core/lib/errors"

type Context = Readonly<{
  records: Pick<HealthRecordResealAdapter, "reseal">
  events: Pick<HealthAccessEventRepository, "prepare">
}>

/** 暗号化し直す人。合成側が配備を運用する人の本人であることを確かめて渡す。 */
export type HealthResealActor = Readonly<{
  accountId: string
  requestId: string
  now: Date
  decidedByHuman: boolean
}>

/**
 * 古い鍵で暗号化した健康の記録の版を、今の鍵で `limit` 行まで暗号化し直す。人の本人の要求だけを受ける。暗号化し直した
 * 行があれば、同じバッチで閲覧の記録に、元と今の鍵の識別子と行の数だけを残す。記録の識別子、従業員、中身は残さず、
 * 返さない。残りが0になるまで同じ入力で呼び直せ、残りが無ければ何も書かない。
 */
export async function resealHealthRecords(
  c: Context,
  input: Readonly<{ fromKeyId: number; limit: number }>,
  actor: HealthResealActor,
): Promise<ResealResult | ValidationError | UnavailableError | "health_human_required"> {
  if (!isResealInput(input))
    return new ValidationError("暗号化し直す入力が不正です", "health_reseal_invalid")
  if (!actor.decidedByHuman) return "health_human_required"
  return c.records.reseal(input, (reseal) =>
    c.events.prepare({
      accountId: actor.accountId,
      requestId: actor.requestId,
      occurredAt: actor.now,
      action: "resealed",
      reseal,
    }),
  )
}
