import { omitKeys } from "@open-base/core/lib/object/utils"
import type { WhistleblowingContentResealAdapter } from "@open-base/core/compliance/whistleblowing/infrastructure/adapters/whistleblowing-content-reseal.adapter"
import type { WhistleblowingAccessEventRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-access-event.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { JsonSealerPort } from "@open-base/core/lib/crypto/json-sealer"
import { isResealInput, type ResealResult } from "@open-base/core/lib/crypto/reseal"
import { UnavailableError, ValidationError } from "@open-base/core/lib/errors"

type Deps = Readonly<{
  sealer: JsonSealerPort
  whistleblowingContentResealAdapter: WhistleblowingContentResealAdapter
  eventsRepository: WhistleblowingAccessEventRepository
}>

/** 暗号化し直す人。合成側が配備を運用する人の本人であることを確かめて渡す。 */
export type WhistleblowingResealActor = Readonly<{
  accountId: string
  requestId: string
  now: Date
  today: string
  decidedByHuman: boolean
}>

type Props = Readonly<{
  readonly fromKeyId: number
  readonly limit: number
  actor: WhistleblowingResealActor
}>

/**
 * 古い鍵で暗号化した通報の中身を、今の鍵で `limit` 行まで暗号化し直す。人の本人の要求だけを受ける。暗号化し直した行が
 * あれば、同じバッチで通報の監査に運用する人の一行を、元と今の鍵の識別子と行の数だけで残す。通報の識別子も中身も
 * 残さず、返さない。残りが0になるまで同じ入力で呼び直せ、残りが無ければ何も書かない。
 */
export class ResealWhistleblowingContent {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(
    props: Props,
  ): Promise<ResealResult | ValidationError | UnavailableError | "whistleblowing_human_required"> {
    if (!isResealInput(omitKeys(props, ["actor"])))
      return new ValidationError("暗号化し直す入力が不正です", "whistleblowing_reseal_invalid")
    if (!props.actor.decidedByHuman) return "whistleblowing_human_required"
    return this.deps.whistleblowingContentResealAdapter.reseal(
      omitKeys(props, ["actor"]),
      (reseal) =>
        this.deps.eventsRepository.prepare({
          actor: "operator",
          accountId: props.actor.accountId,
          requestId: props.actor.requestId,
          occurredAt: props.actor.now,
          occurredOn: props.actor.today,
          action: "resealed",
          reseal,
        }),
      this.deps.sealer,
    )
  }
}
