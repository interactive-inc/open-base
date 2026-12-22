import { ForbiddenError } from "@open-base/core/lib/errors"
import { type WhistleblowingDesignation } from "@open-base/core/compliance/whistleblowing/lib/whistleblowing-designation-rules"
import { type WhistleblowingKind } from "@open-base/core/compliance/whistleblowing/domain/values/whistleblowing-submission.value"
import { WhistleblowingDesignationEntity } from "@open-base/core/compliance/whistleblowing/domain/entities/whistleblowing-designation.entity"

/** 要求の主体について、合成側が認証の結果とCompanyの名簿から確かめた事実。 */
type WhistleblowingRequester = Readonly<{
  /** 人の本人のサインインのセッションで、MCPや自動接続を経由していないか。 */
  human: boolean
  /** 機械用資格情報で認証したか。 */
  machine: boolean
  /** 今日在籍し、セッションのアカウントがその従業員に結び付いているか。 */
  activeEmployee: boolean
  /** その従業員を指す指定の最新の版。 */
  designations: ReadonlyArray<
    Pick<WhistleblowingDesignation, "id" | "kinds" | "status" | "acknowledged_on">
  >
}>

/** 担当者として通報の中身を読み書きできる範囲。 */
type WhistleblowingHandlerGrant = Readonly<{
  kinds: ReadonlySet<WhistleblowingKind>
  designationIds: ReadonlyArray<string>
}>

export class ResolveWhistleblowingHandlerService {
  /**
   * 通報の中身と通報者を特定させる情報に触れられるかを決める、通常の権限の外にある拒否。今指定を受けて受諾した担当者の
   * 人の本人だけを通し、受け持つ種類を返す。ロール、技術的な権限、管理者、監査の閲覧、例外の権限、AIと他のサービスは
   * どれも根拠にしない。権限の一覧はこの判定に渡さない。
   */
  resolveWhistleblowingHandler(
    requester: WhistleblowingRequester,
  ): WhistleblowingHandlerGrant | ForbiddenError {
    if (!requester.human || requester.machine || !requester.activeEmployee) {
      return new ForbiddenError("whistleblowing_handler_required")
    }

    const effective = requester.designations.filter((designation) =>
      WhistleblowingDesignationEntity.isEffective(designation),
    )

    if (effective.length === 0) {
      return new ForbiddenError("whistleblowing_handler_required")
    }

    return {
      kinds: new Set(effective.flatMap((designation) => designation.kinds)),
      designationIds: effective.map((designation) => designation.id),
    }
  }
}
