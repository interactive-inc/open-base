import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { ObjectiveChangeValue } from "@open-base/core/goal/objective/domain/values/objective-change.value"
import type { ObjectiveViewer } from "@open-base/core/goal/objective/domain/values/objective-viewer.value"

type Props = Readonly<{
  /** 利用者が送った版。 */
  version: ObjectiveChangeValue
  /** 登録した人の従業員。版を足しても変えない。 */
  createdBy: string
}>

/** 記録する人の従業員。 */
type ObjectiveChangeContext = Readonly<{ employeeId: string }>

/**
 * 会社と組織の目標の版。登録した人と今の責任者だけが変更、閉じる、取り消すを記録できる。閉じた目標と取り消した目標には
 * 版を足さない。閉じると取り消すは内容を変えない。
 */
export class ObjectiveEntity {
  /** 上位の目標をたどれる段数の上限。会社の目標から数えて、この段数を超える組織の目標は作れない。 */
  static readonly MAX_DEPTH = 5

  readonly version
  readonly createdBy

  constructor(props: Props) {
    this.version = props.version
    this.createdBy = props.createdBy
    Object.freeze(this)
  }

  static open(
    command: ObjectiveChangeValue,
    context: ObjectiveChangeContext,
  ): ObjectiveEntity | ApplicationError {
    if (command.expected_revision !== 0) {
      return new ConflictError("objective_revision_conflict")
    }

    if (command.action !== "register") {
      return new ConflictError("invalid_objective_transition")
    }

    return new ObjectiveEntity({ version: command, createdBy: context.employeeId })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  get status() {
    if (this.version.action === "close") {
      return "closed"
    }

    return this.version.action === "cancel" ? "cancelled" : "active"
  }

  /** 目標を管理できるのは、登録した人と今の責任者だけ。管理の権限だけでは管理できない。 */
  isManagedBy(employeeId: string) {
    return this.createdBy === employeeId || this.version.owner_id === employeeId
  }

  /**
   * 目標を閲覧できるか。登録した人、責任者、明示した閲覧者と、範囲に組織を含めたときの担当の組織を主務とする人に限る。
   * 範囲は最新の版で決め、過去の版の範囲では判断しない。`ObjectiveRepository` の問い合わせも同じ条件で絞る。
   */
  isVisibleTo(viewer: ObjectiveViewer) {
    return (
      this.isManagedBy(viewer.employeeId) ||
      this.version.visibility.viewer_ids.includes(viewer.employeeId) ||
      (this.version.visibility.organization &&
        viewer.organizationUnitId !== null &&
        this.version.organization_id === viewer.organizationUnitId)
    )
  }

  /** 次の版。登録した人は前の版から引き継ぐ。 */
  change(
    command: ObjectiveChangeValue,
    context: ObjectiveChangeContext,
  ): ObjectiveEntity | ApplicationError {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("objective_revision_conflict")
    }

    if (this.status !== "active") {
      return new ConflictError("objective_finalized")
    }

    if (
      command.id !== this.id ||
      command.action === "register" ||
      command.level !== this.version.level
    ) {
      return new ConflictError("invalid_objective_transition")
    }

    if (!this.isManagedBy(context.employeeId)) {
      return new ConflictError("objective_manager_required")
    }

    if (command.action !== "amend" && !command.hasSameContent(this.version)) {
      return new ConflictError("invalid_objective_transition")
    }

    return new ObjectiveEntity({ version: command, createdBy: this.createdBy })
  }

  /**
   * 指した上位の目標を置けない理由。`ancestors` は上位の目標から順にたどった最新の版。閲覧できない目標は、
   * 無い目標と区別しない。
   */
  parentFailure(ancestors: readonly ObjectiveEntity[], viewer: ObjectiveViewer) {
    const parent = ancestors[0]

    if (
      !parent ||
      parent.revision !== this.version.parent?.revision ||
      parent.status !== "active" ||
      !parent.isVisibleTo(viewer)
    ) {
      return new ConflictError("objective_parent_unavailable")
    }

    if (ancestors.some((step) => step.id === this.id)) {
      return new ConflictError("objective_parent_cycle")
    }

    if (ancestors.length >= ObjectiveEntity.MAX_DEPTH) {
      return new ConflictError("objective_hierarchy_too_deep")
    }

    return null
  }
}
