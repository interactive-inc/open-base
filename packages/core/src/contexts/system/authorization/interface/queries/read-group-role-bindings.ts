import {
  systemGroupRoleBindings,
  systemIamRoles,
} from "@open-base/core/database/schema/system/authorization/roles"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { UnavailableError } from "@open-base/core/lib/errors"
import { and, asc, eq, isNull } from "drizzle-orm"

type Props = Readonly<{
  /** 省くと、全てのグループの割り当てを返す。 */
  groupId?: string
}>

type Binding = Readonly<{
  id: string
  groupId: string
  roleId: string
  roleKey: string
  roleName: string
  createdAt: Date
}>

/** グループに今付いているロールを、グループ、ロールの符号の順で返す。 */
export class ReadGroupRoleBindings {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<ReadonlyArray<Binding> | UnavailableError> {
    try {
      return await this.c.var.database
        .select({
          id: systemGroupRoleBindings.id,
          groupId: systemGroupRoleBindings.groupId,
          roleId: systemGroupRoleBindings.roleId,
          roleKey: systemIamRoles.key,
          roleName: systemIamRoles.name,
          createdAt: systemGroupRoleBindings.createdAt,
        })
        .from(systemGroupRoleBindings)
        .innerJoin(systemIamRoles, eq(systemIamRoles.id, systemGroupRoleBindings.roleId))
        .where(
          and(
            isNull(systemGroupRoleBindings.revokedAt),
            props.groupId === undefined
              ? undefined
              : eq(systemGroupRoleBindings.groupId, props.groupId),
          ),
        )
        .orderBy(asc(systemGroupRoleBindings.groupId), asc(systemIamRoles.key))
    } catch (cause) {
      return new UnavailableError("ロールの割り当てを読めません", "iam_unavailable", { cause })
    }
  }
}
