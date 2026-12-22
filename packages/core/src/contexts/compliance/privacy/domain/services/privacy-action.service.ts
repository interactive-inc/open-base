import { ConflictError, type ApplicationError } from "@open-base/core/lib/errors"
import {
  type PrivacyDisclosureSource,
  type StoredPrivacyAction,
} from "@open-base/core/compliance/privacy/lib/privacy-action-rules"
import {
  type PrivacyRequestKind,
  type PrivacyRequestStatus,
} from "@open-base/core/compliance/privacy/domain/values/privacy-request.value"
import { privacyTransitionRules } from "@open-base/core/compliance/privacy/lib/privacy-transition-rules"

/** 対応を記録するときに読む、請求の最新の版と本人確認。 */
export type PrivacyActionContext = Readonly<{
  kind: PrivacyRequestKind
  status: PrivacyRequestStatus
  verified: boolean
}>

type ActionShape =
  | Readonly<{ kind: "correction" | "erasure" }>
  | Readonly<{ kind: "suspension"; scope: "use" | "third_party_provision" }>
  | Readonly<{ kind: "disclosure"; sources: ReadonlyArray<PrivacyDisclosureSource> }>

export class PrivacyActionService {
  /**
   * 請求の種類ごとに記録できる対応。利用の停止と消去の請求（法35条1項）には、利用の停止と消去のどちらでも応じられる。
   * 第三者への提供の停止（35条3項）には提供を止めた範囲で応じる。第三者提供の記録の開示（33条5項）は、この業務の記録
   * だけを書き出す。
   */
  private allowed(kind: PrivacyRequestKind, action: ActionShape) {
    switch (action.kind) {
      case "correction":
        return kind === "correction"
      case "erasure":
        return kind === "erasure" || kind === "suspension"
      case "suspension":
        return action.scope === "use"
          ? kind === "suspension" || kind === "erasure"
          : kind === "third_party_stop"
      case "disclosure":
        return (
          kind === "disclosure" ||
          (kind === "provision_record_disclosure" &&
            action.sources.every((source) => source === "provision"))
        )
    }
  }

  /**
   * 請求に応じた対応を記録できるか。終えた請求には記録せず、本人確認を済ませるまでは書き出しも引き渡しも記録もしない。
   */
  checkPrivacyAction(context: PrivacyActionContext, action: ActionShape): ApplicationError | null {
    if (privacyTransitionRules.isPrivacyRequestFinal(context.status)) {
      return new ConflictError("privacy_request_closed")
    }

    if (!context.verified) {
      return new ConflictError("privacy_identity_unverified")
    }

    if (!this.allowed(context.kind, action)) {
      return new ConflictError("privacy_action_kind_mismatch")
    }

    return null
  }

  /** 保存する対応の記録から、種類の判断に使う形を取り出す。 */
  actionShapeOf(action: StoredPrivacyAction["action"]): ActionShape {
    switch (action.kind) {
      case "suspension":
        return { kind: "suspension", scope: action.scope }
      case "disclosure":
        return {
          kind: "disclosure",
          sources: action.references.map((reference) => reference.source),
        }
      default:
        return { kind: action.kind }
    }
  }
}
