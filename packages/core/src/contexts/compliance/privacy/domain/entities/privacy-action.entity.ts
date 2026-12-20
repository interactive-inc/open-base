import {
  storedPrivacyActionSchema,
  type StoredPrivacyAction,
} from "@open-base/core/compliance/privacy/domain/privacy-command"
import {
  actionShapeOf,
  checkPrivacyAction,
  type PrivacyActionContext,
  type PrivacyActionFailure,
} from "@open-base/core/compliance/privacy/domain/policies/privacy-action.policy"

/**
 * 請求に応じて行ったことの一件。追記だけで版を足さない。開示は書き出した記録の識別子と版、訂正は所有する業務で訂正した
 * 版、利用の停止は止めた範囲、消去は引き渡した先と結果を持ち、記録の中身は写さない。
 */
export class PrivacyActionEntity {
  private constructor(readonly snapshot: Readonly<StoredPrivacyAction>) {
    Object.freeze(this)
  }

  static record(
    input: StoredPrivacyAction,
    context: PrivacyActionContext,
  ): PrivacyActionEntity | PrivacyActionFailure {
    const next = Object.freeze(storedPrivacyActionSchema.parse(input))
    const failure = checkPrivacyAction(context, actionShapeOf(next.action))
    return failure ?? new PrivacyActionEntity(next)
  }
}
