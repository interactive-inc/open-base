import { AccountRoleGrantsService } from "@open-base/core/system/authorization/domain/services/account-role-grants.service"
import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql, type SQL } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { IamRoleEntity } from "@open-base/core/system/authorization/domain/entities/iam-role.entity"
import { RoleBindingEntity } from "@open-base/core/system/authorization/domain/entities/role-binding.entity"

const grants = new AccountRoleGrantsService()

type SystemAuthorizationGraph = Readonly<{
  roles: ReadonlyArray<IamRoleEntity>
  bindings: ReadonlyArray<RoleBindingEntity>
}>

type ResolvedSystemAuthorization = Readonly<{
  permissionKeys: ReadonlySet<string>
  scopedPermissionKeys: ReadonlyMap<string, ReadonlySet<string>>
  roleKeys: ReadonlyArray<string>
}>

// JOIN の中で本人へ絞り、他 Account の付与と permission を materialize しない。
// Account の状態と付与を 1 文で読む。Account が無ければ行は無く、付与が無ければ付与の列が NULL の 1 行を返す。
function accountGrantsSql(accountId: AccountIdValue["value"]): SQL {
  return sql`SELECT
  account.status AS account_status,
  grant_row.role_id,
  grant_row.role_key,
  grant_row.role_kind,
  grant_row.role_resource_type,
  grant_row.role_name,
  grant_row.role_created_at,
  grant_row.role_updated_at,
  grant_row.binding_id,
  grant_row.account_id,
  grant_row.resource_type,
  grant_row.resource_id,
  grant_row.binding_created_at,
  grant_row.revoked_at,
  grant_row.permission_key
FROM system_accounts AS account
LEFT JOIN (
  SELECT
    role.id AS role_id,
    role.key AS role_key,
    role.kind AS role_kind,
    role.resource_type AS role_resource_type,
    role.name AS role_name,
    role.created_at AS role_created_at,
    role.updated_at AS role_updated_at,
    binding.id AS binding_id,
    binding.account_id,
    binding.resource_type,
    binding.resource_id,
    binding.created_at AS binding_created_at,
    binding.revoked_at,
    permission.permission_key
  FROM system_account_role_bindings AS binding
  INNER JOIN system_iam_roles AS role ON role.id = binding.role_id
  LEFT JOIN system_iam_role_permissions AS permission ON permission.role_id = role.id
  WHERE binding.account_id = ${accountId}
) AS grant_row ON grant_row.account_id = account.id
WHERE account.id = ${accountId}
ORDER BY grant_row.role_id, grant_row.permission_key`
}

export class SystemD1AuthorizationAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /**
   * Account の状態と付与を読む 1 文。呼び出し側は自分の読取と同じ batch に入れて往復を減らし、
   * 結果を restoreForAccount で復元できる。
   */
  statementForAccount(accountId: AccountIdValue["value"]): D1PreparedStatement {
    return toD1Statement(this.c.env.DB, accountGrantsSql(accountId))
  }

  async loadForAccount(
    accountId: AccountIdValue["value"],
  ): Promise<SystemAuthorizationGraph | null | Error> {
    try {
      const rows = await this.statementForAccount(accountId).all<Record<string, unknown>>()

      return this.restoreForAccount(rows)
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to resolve System authorization")
    }
  }

  /** statementForAccount の結果から付与の graph を復元する。 */
  restoreForAccount(
    result: D1Result<Record<string, unknown>> | undefined,
  ): SystemAuthorizationGraph | null | Error {
    return grants.restore<IamRoleEntity, RoleBindingEntity>(
      result?.results,
      IamRoleEntity,
      RoleBindingEntity,
    )
  }

  async resolveForAccount(command: {
    accountId: AccountIdValue["value"]
    resource: Readonly<{ type: string; id: string }> | null
    at: Date
  }): Promise<ResolvedSystemAuthorization | null | Error> {
    if (!Number.isSafeInteger(command.at.getTime())) {
      return new Error("System authorization time is invalid")
    }

    return this.resolveGraph(await this.loadForAccount(command.accountId), command)
  }

  /** 読み済みの付与の graph から、指定した資源と時点の権限を解決する。 */
  resolveGraph(
    graph: SystemAuthorizationGraph | null | Error,
    command: Readonly<{ resource: Readonly<{ type: string; id: string }> | null; at: Date }>,
  ): ResolvedSystemAuthorization | null | Error {
    return grants.resolve(graph, command)
  }
}
