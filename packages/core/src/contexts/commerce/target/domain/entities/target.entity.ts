import { ConflictError } from "@open-base/core/lib/errors"
import { groupBy, sameJson } from "@open-base/core/lib/utils"
import type { TargetChangeValue } from "@open-base/core/commerce/target/domain/values/target-change.value"

type Props = Readonly<{
  version: TargetChangeValue
  /** 登録した人の従業員。版を足しても変えない。 */
  createdBy: string
}>

/**
 * 営業目標の版。登録した人と今の責任者だけが変更と取消を記録できる。対象の範囲と期間は登録した後に変えず、取り消した
 * 目標には版を足さない。取消は内容を変えない。
 */
export class TargetEntity {
  readonly version
  readonly createdBy

  constructor(props: Props) {
    this.version = props.version
    this.createdBy = props.createdBy
    Object.freeze(this)
  }

  /** 最初の版。記録する人を登録した人にする。 */
  static open(command: TargetChangeValue, employeeId: string) {
    if (command.expected_revision !== 0) {
      return new ConflictError("target_revision_conflict")
    }

    if (command.action !== "register") {
      return new ConflictError("invalid_target_transition")
    }

    return new TargetEntity({ version: command, createdBy: employeeId })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  get status() {
    return this.version.action === "cancel" ? "cancelled" : "active"
  }

  /** 対象の組織か担当者が今日あるかを確かめる版か。対象は登録した後に変えないので、最初の版だけで確かめる。 */
  get checksScope() {
    return this.version.action === "register" && this.version.scope.kind !== "company"
  }

  /** 次の版。 */
  change(command: TargetChangeValue, employeeId: string) {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("target_revision_conflict")
    }

    if (this.status !== "active") {
      return new ConflictError("target_cancelled")
    }

    if (
      command.id !== this.id ||
      command.action === "register" ||
      !sameJson(command.scope, this.version.scope) ||
      command.starts_on !== this.version.starts_on ||
      command.ends_on !== this.version.ends_on
    ) {
      return new ConflictError("invalid_target_transition")
    }

    if (!this.isManagedBy(employeeId)) {
      return new ConflictError("target_manager_required")
    }

    if (command.action === "cancel" && !command.hasSameContent(this.version)) {
      return new ConflictError("invalid_target_transition")
    }

    return new TargetEntity({ version: command, createdBy: this.createdBy })
  }

  /** 目標を管理できるのは、登録した人と今の責任者だけ。変更の権限だけでは管理できない。 */
  isManagedBy(employeeId: string) {
    return this.createdBy === employeeId || this.version.owner_id === employeeId
  }

  /**
   * 目標を閲覧できるか。登録した人、責任者、明示した閲覧者と、担当者の目標の本人に限る。範囲は最新の版で決め、
   * データベースの問い合わせも同じ条件で絞る。
   */
  isVisibleTo(employeeId: string) {
    return (
      this.isManagedBy(employeeId) ||
      this.version.visibility.viewer_ids.includes(employeeId) ||
      (this.version.scope.kind === "employee" && this.version.scope.employee_id === employeeId)
    )
  }

  /**
   * 数える商談の担当。会社全体の目標は `null` にして、担当の無い商談も数える。組織の目標は、対象の部署と、渡した木でその下に
   * ある部署の商談を数える。対象の部署は、今日は木に無くても数える。
   */
  opportunityAssignee(
    organizationUnits: ReadonlyArray<Readonly<{ id: string; parentId: string | null }>>,
  ) {
    if (this.version.scope.kind === "company") {
      return null
    }

    if (this.version.scope.kind === "employee") {
      return { employeeId: this.version.scope.employee_id }
    }

    const children = groupBy(organizationUnits, (unit) => unit.parentId)
    const ids = new Set([this.version.scope.organization_id])

    // 足した部署も続けてたどるので、何段下でも一巡で集まる。
    for (const id of ids) {
      for (const unit of children.get(id) ?? []) {
        ids.add(unit.id)
      }
    }

    return { organizationUnitIds: [...ids] }
  }

  /** 前の版から責任者を変えたか。取消は内容を変えないので当たらない。 */
  changesOwner(previous: TargetEntity | null) {
    return this.version.action !== "cancel" && previous?.version.owner_id !== this.version.owner_id
  }

  /** 前の版から新しく加えた閲覧者。 */
  addedViewers(previous: TargetEntity | null) {
    if (this.version.action === "cancel") {
      return []
    }

    const known = new Set(previous?.version.visibility.viewer_ids ?? [])

    return this.version.visibility.viewer_ids.filter((viewer) => !known.has(viewer))
  }

  /** 前の版から会社目標を新しく結び付けたか。 */
  changesObjective(previous: TargetEntity | null) {
    return (
      this.version.action !== "cancel" &&
      this.version.objective !== null &&
      !sameJson(previous?.version.objective ?? null, this.version.objective)
    )
  }
}
