import { systemGroupRoleBindings } from "@open-base/core/database/schema/system/authorization/roles"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { abortUnless } from "@open-base/core/lib/database/abort-unless"
import { abortWhenPreviousStatementChangedNoRows } from "@open-base/core/lib/database/abort-when-previous-statement-changed-no-rows"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { isAbortedByGuard } from "@open-base/core/lib/database/is-aborted-by-guard"
import {
  type ApplicationError,
  ConflictError,
  ForbiddenError,
  UnavailableError,
} from "@open-base/core/lib/errors"
import { SystemAuditActionValue } from "@open-base/core/system/audit/domain/values/system-audit-action.value"
import { GroupRoleBindingEntity } from "@open-base/core/system/authorization/domain/entities/group-role-binding.entity"
import { SystemActorRoleGuardAdapter } from "@open-base/core/system/authorization/infrastructure/adapters/system-actor-role-guard.adapter"
import { and, eq, isNull, sql } from "drizzle-orm"

/** グループに付けたロールの行の読み書き。付ける人がロールの権限を全て持つことを、保存と同じバッチで確かめる。 */
export class GroupRoleBindingRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** 今付いている割り当てを返す。取り消したものは返さない。 */
  async find(
    props: Readonly<{ groupId: string; roleId: string }>,
  ): Promise<GroupRoleBindingEntity | null | UnavailableError> {
    try {
      const rows = await this.c.var.database
        .select()
        .from(systemGroupRoleBindings)
        .where(
          and(
            eq(systemGroupRoleBindings.groupId, props.groupId),
            eq(systemGroupRoleBindings.roleId, props.roleId),
            isNull(systemGroupRoleBindings.revokedAt),
          ),
        )

      return rows[0] === undefined ? null : new GroupRoleBindingEntity(rows[0])
    } catch (cause) {
      return this.unavailable(cause)
    }
  }

  /**
   * 付けた割り当てを保存する。ロールを強くする変更と同時に届いても、強いロールが付いたまま残らないように、
   * ロールの今の権限を同じバッチで確かめる。
   */
  async create(
    binding: GroupRoleBindingEntity,
  ): Promise<GroupRoleBindingEntity | ApplicationError> {
    return this.write(binding, [
      toD1Statement(
        this.c.env.DB,
        abortUnless({
          database: this.c.var.database,
          condition: sql`NOT EXISTS (SELECT 1 FROM system_iam_role_permissions
            WHERE role_id = ${binding.roleId} AND permission_key IN ('iam:write', 'system:admin'))`,
          reason: "role_grants_roles",
        }),
      ),
      toD1Statement(
        this.c.env.DB,
        this.c.var.database.insert(systemGroupRoleBindings).values({ ...binding }),
      ),
      ...this.c.var.revisions.access.audit({
        action: new SystemAuditActionValue({ name: "systemIamGroupRoleBindingCreated" }).value,
        targetType: "system:group-role-binding",
        targetId: binding.id,
        after: binding.toAudit(),
      }),
    ])
  }

  /** 取り消した割り当てを保存する。 */
  async revoke(
    binding: GroupRoleBindingEntity,
  ): Promise<GroupRoleBindingEntity | ApplicationError> {
    return this.write(binding, [
      toD1Statement(
        this.c.env.DB,
        this.c.var.database
          .update(systemGroupRoleBindings)
          .set({ revokedAt: binding.revokedAt })
          .where(
            and(
              eq(systemGroupRoleBindings.id, binding.id),
              isNull(systemGroupRoleBindings.revokedAt),
            ),
          ),
      ),
      abortWhenPreviousStatementChangedNoRows(this.c.env.DB),
      ...this.c.var.revisions.access.audit({
        action: new SystemAuditActionValue({ name: "systemIamGroupRoleBindingRevoked" }).value,
        targetType: "system:group-role-binding",
        targetId: binding.id,
        before: binding.toAudit(),
      }),
    ])
  }

  private async write(
    binding: GroupRoleBindingEntity,
    statements: ReadonlyArray<D1PreparedStatement>,
  ): Promise<GroupRoleBindingEntity | ApplicationError> {
    try {
      await this.c.env.DB.batch([
        ...this.c.var.revisions.access.guards,
        new SystemActorRoleGuardAdapter(this.c).prepare({
          actorAccountId: this.c.var.revisions.access.accountId,
          storedRoleId: binding.roleId,
        }),
        ...statements,
      ])

      return binding
    } catch (cause) {
      if (cause instanceof Error && cause.message.includes("integer overflow")) {
        return new ForbiddenError("forbidden", "forbidden", { cause })
      }

      if (isAbortedByGuard(cause, "role_grants_roles")) {
        return new ConflictError(
          "ほかの人にロールを割り当てられるロールは、グループに付けられません",
          "role_grants_roles",
          { cause },
        )
      }

      if (
        isAbortedByGuard(cause) ||
        (cause instanceof Error && cause.message.includes("UNIQUE constraint failed"))
      ) {
        return new ConflictError("割り当てが先に変わりました", "group_role_changed", { cause })
      }

      return this.unavailable(cause)
    }
  }

  private unavailable(cause: unknown): UnavailableError {
    return new UnavailableError("ロールの割り当てを読み書きできません", "iam_unavailable", {
      cause,
    })
  }
}
