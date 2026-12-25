import type { ApplicationError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { GroupRoleBindingEntity } from "@open-base/core/system/authorization/domain/entities/group-role-binding.entity"
import type { GroupRoleBindingRepository } from "@open-base/core/system/authorization/infrastructure/repositories/group-role-binding.repository"

type Deps = Readonly<{ bindings: GroupRoleBindingRepository }>

type Props = Readonly<{ groupId: string; roleId: string }>

/** グループからロールを外す。付いていなければ何もせず、`null` を返す。 */
export class RevokeGroupRole {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<GroupRoleBindingEntity | null | ApplicationError> {
    const existing = await this.deps.bindings.find(props)

    if (existing === null || existing instanceof Error) {
      return existing
    }

    return this.deps.bindings.revoke(existing.revoke(this.c.var.now()))
  }
}
