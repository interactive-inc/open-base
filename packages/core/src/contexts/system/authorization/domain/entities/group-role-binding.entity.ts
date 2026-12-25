import { ConflictError, ValidationError } from "@open-base/core/lib/errors"
import type { IamRoleEntity } from "@open-base/core/system/authorization/domain/entities/iam-role.entity"

type Props = Readonly<{
  id: string
  groupId: string
  roleId: string
  createdAt: Date
  revokedAt: Date | null
}>

/** グループに付けたロール。グループの一員は、今いる間だけこのロールの権限を持つ。 */
export class GroupRoleBindingEntity {
  readonly id: Props["id"]
  readonly groupId: Props["groupId"]
  readonly roleId: Props["roleId"]
  readonly createdAt: Props["createdAt"]
  readonly revokedAt: Props["revokedAt"]

  constructor(props: Props) {
    this.id = props.id
    this.groupId = props.groupId
    this.roleId = props.roleId
    this.createdAt = props.createdAt
    this.revokedAt = props.revokedAt

    Object.freeze(this)
  }

  /**
   * グループにロールを付ける。
   *
   * ほかの人にロールを割り当てられるロールは付けられない。グループへ人を入れる人は権限の管理者とは限らず、入れるだけで
   * 管理者を増やせてしまうため。対象を限ったロールは、グループでは対象を選べないので付けられない。
   */
  static bind(
    props: Readonly<{ id: string; groupId: string; role: IamRoleEntity; at: Date }>,
  ): GroupRoleBindingEntity | ConflictError | ValidationError {
    if (!props.role.acceptsBindingResource(null)) {
      return new ValidationError(
        "対象を限ったロールはグループに付けられません",
        "invalid_role_binding",
      )
    }

    if (props.role.canGrantRoles) {
      return new ConflictError(
        "ほかの人にロールを割り当てられるロールは、グループに付けられません",
        "role_grants_roles",
      )
    }

    return new GroupRoleBindingEntity({
      id: props.id,
      groupId: props.groupId,
      roleId: props.role.id,
      createdAt: props.at,
      revokedAt: null,
    })
  }

  revoke(at: Date): GroupRoleBindingEntity {
    return new GroupRoleBindingEntity({
      ...this,
      revokedAt: at < this.createdAt ? this.createdAt : at,
    })
  }

  /** 監査に残す項目。 */
  toAudit() {
    return { group_id: this.groupId, role_id: this.roleId }
  }
}
