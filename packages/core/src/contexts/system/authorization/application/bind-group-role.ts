import { type ApplicationError, NotFoundError, UnavailableError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { GroupRoleBindingEntity } from "@open-base/core/system/authorization/domain/entities/group-role-binding.entity"
import { IamRoleIdValue } from "@open-base/core/system/authorization/domain/values/iam-role-id.value"
import type { GroupRoleBindingRepository } from "@open-base/core/system/authorization/infrastructure/repositories/group-role-binding.repository"
import type { SystemRoleCatalogRepository } from "@open-base/core/system/authorization/infrastructure/repositories/system-role-catalog.repository"

type Deps = Readonly<{
  bindings: GroupRoleBindingRepository
  roles: SystemRoleCatalogRepository
}>

type Props = Readonly<{
  /** あることを入口が確かめたグループ。 */
  groupId: string
  roleId: string
}>

/** グループにロールを付ける。既に付いていれば、その割り当てを返す。 */
export class BindGroupRole {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<GroupRoleBindingEntity | ApplicationError> {
    const existing = await this.deps.bindings.find(props)

    if (existing !== null) {
      return existing
    }

    const role = IamRoleIdValue.isValid(props.roleId)
      ? await this.deps.roles.find(props.roleId)
      : null

    if (role instanceof Error) {
      return new UnavailableError("ロールを読めません", "iam_unavailable", { cause: role })
    }

    if (role === null) {
      return new NotFoundError("ロールがありません", "role_not_found")
    }

    const binding = GroupRoleBindingEntity.bind({
      id: this.c.var.uuid(),
      groupId: props.groupId,
      role,
      at: this.c.var.now(),
    })

    return binding instanceof Error ? binding : this.deps.bindings.create(binding)
  }
}
