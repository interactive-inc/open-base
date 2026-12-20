import type { WhistleblowingContentResealAdapter } from "@open-base/core/compliance/whistleblowing/infrastructure/adapters/whistleblowing-content-reseal.adapter"
import type { WhistleblowingAccessEventRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-access-event.repository"
import { isResealInput, type ResealResult } from "@open-base/core/lib/d1/reseal-sealed-rows"
import { UnavailableError, ValidationError } from "@open-base/core/lib/errors"

type Context = Readonly<{
  contents: Pick<WhistleblowingContentResealAdapter, "reseal">
  events: Pick<WhistleblowingAccessEventRepository, "prepare">
}>

/** 暗号化し直す人。合成側が配備を運用する人の本人であることを確かめて渡す。 */
export type WhistleblowingResealActor = Readonly<{
  accountId: string
  requestId: string
  now: Date
  today: string
  decidedByHuman: boolean
}>

/**
 * 古い鍵で暗号化した通報の中身を、今の鍵で `limit` 行まで暗号化し直す。人の本人の要求だけを受ける。暗号化し直した行が
 * あれば、同じバッチで通報の監査に運用する人の一行を、元と今の鍵の識別子と行の数だけで残す。通報の識別子も中身も
 * 残さず、返さない。残りが0になるまで同じ入力で呼び直せ、残りが無ければ何も書かない。
 */
export async function resealWhistleblowingContent(
  c: Context,
  input: Readonly<{ fromKeyId: number; limit: number }>,
  actor: WhistleblowingResealActor,
): Promise<ResealResult | ValidationError | UnavailableError | "whistleblowing_human_required"> {
  if (!isResealInput(input))
    return new ValidationError("暗号化し直す入力が不正です", "whistleblowing_reseal_invalid")
  if (!actor.decidedByHuman) return "whistleblowing_human_required"
  return c.contents.reseal(input, (reseal) =>
    c.events.prepare({
      actor: "operator",
      accountId: actor.accountId,
      requestId: actor.requestId,
      occurredAt: actor.now,
      occurredOn: actor.today,
      action: "resealed",
      reseal,
    }),
  )
}
