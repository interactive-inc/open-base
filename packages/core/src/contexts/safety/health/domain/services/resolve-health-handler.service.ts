import { ForbiddenError } from "@open-base/core/lib/errors"
import {
  type HealthDesignation,
  type HealthScope,
} from "@open-base/core/safety/health/lib/health-designation-rules"
import { HealthDesignationEntity } from "@open-base/core/safety/health/domain/entities/health-designation.entity"

/** 要求の主体について、合成側が認証の結果とCompanyの名簿から確かめた事実。 */
type HealthRequester = Readonly<{
  /** 人の本人のサインインのセッションで、MCPや自動接続を経由していないか。 */
  human: boolean
  /** 機械用資格情報で認証したか。 */
  machine: boolean
  /** 今日在籍し、セッションのアカウントがその従業員に結び付いているか。 */
  activeEmployee: boolean
  /** その従業員を指す指定の最新の版。 */
  designations: ReadonlyArray<
    Pick<HealthDesignation, "id" | "scopes" | "status" | "acknowledged_on">
  >
}>

/** 担当者として健康の記録を読み書きできる範囲。 */
type HealthHandlerGrant = Readonly<{
  scopes: ReadonlySet<HealthScope>
  designationIds: ReadonlyArray<string>
}>

export class ResolveHealthHandlerService {
  /**
   * 健康の記録に触れられるかを決める、通常の権限の外にある拒否。今指定を受けて受諾した担当者の人の本人だけを通し、受け
   * 持つ範囲を返す。ロール、技術的な権限、管理者、監査の閲覧、例外の権限、人の代理のAI、自律のAI、他のサービスはどれも
   * 根拠にしない。権限の一覧はこの判定に渡さない。
   */
  resolveHealthHandler(requester: HealthRequester): HealthHandlerGrant | ForbiddenError {
    if (!requester.human || requester.machine || !requester.activeEmployee) {
      return new ForbiddenError("health_handler_required")
    }

    const effective = requester.designations.filter((designation) =>
      HealthDesignationEntity.isEffective(designation),
    )

    if (effective.length === 0) {
      return new ForbiddenError("health_handler_required")
    }

    return {
      scopes: new Set(effective.flatMap((designation) => designation.scopes)),
      designationIds: effective.map((designation) => designation.id),
    }
  }
}
