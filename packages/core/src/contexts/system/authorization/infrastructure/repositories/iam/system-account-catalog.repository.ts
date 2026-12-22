import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { accountChanges } from "@open-base/core/database/statements/system/identity/account-changes"
import { SystemLastRootGuardAdapter } from "@open-base/core/system/authorization/infrastructure/adapters/iam/system-last-root-guard.adapter"
import {
  type AccountId,
  zAccountId,
} from "@open-base/core/system/identity/lib/authentication/account-id"
import type { AccountStatus } from "@open-base/core/system/identity/lib/authentication/account-status"
import { ChangeAccountAccessService } from "@open-base/core/system/identity/domain/services/change-account-access.service"

const changeAccountAccessService = new ChangeAccountAccessService()

type AccountRow = Readonly<{
  id: string
  status: unknown
  token_version: unknown
  closed_at: unknown
  created_at: unknown
  updated_at: unknown
}>

type RoleKeyRow = Readonly<{
  account_id: string
  role_key: string
}>

type SystemAccountCatalogView = Readonly<{
  id: AccountId
  status: AccountStatus
  tokenVersion: number
  roleKeys: ReadonlyArray<string>
  createdAt: Date
  updatedAt: Date
}>

type SystemAccountStatusUpdate = "updated" | "unchanged" | "conflict" | "forbidden" | "last_root"

/** AccountEntity一覧と、失効を伴うstatus変更をCompanyなしで保存する。 */
export class SystemAccountCatalogRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async findMany(): Promise<ReadonlyArray<SystemAccountCatalogView> | Error> {
    try {
      const accounts = await toD1Statement(
        this.c.env.DB,
        sql`SELECT id, status, token_version, closed_at, created_at, updated_at
         FROM system_accounts
         WHERE closed_at IS NULL
         ORDER BY id`,
      ).all<AccountRow>()

      const roleKeys = await toD1Statement(
        this.c.env.DB,
        sql`SELECT binding.account_id, role.key AS role_key
         FROM system_role_bindings binding
         INNER JOIN system_iam_roles role ON role.id = binding.role_id
         WHERE binding.revoked_at IS NULL
         ORDER BY binding.account_id, role.key`,
      ).all<RoleKeyRow>()

      if (!accounts.success || !roleKeys.success) {
        return new Error("failed to list System Accounts")
      }

      const views: Array<SystemAccountCatalogView> = []

      for (const row of accounts.results) {
        const view = this.toView(row, roleKeys.results)

        if (view instanceof Error) {
          return view
        }

        views.push(view)
      }

      return Object.freeze(views)
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to list System Accounts")
    }
  }

  async find(accountId: AccountId): Promise<SystemAccountCatalogView | null | Error> {
    try {
      const row = await toD1Statement(
        this.c.env.DB,
        sql`SELECT id, status, token_version, closed_at, created_at, updated_at
         FROM system_accounts
         WHERE id = ${accountId} AND closed_at IS NULL
         LIMIT 1`,
      ).first<AccountRow>()

      if (row === null) {
        return null
      }

      const roleKeys = await toD1Statement(
        this.c.env.DB,
        sql`SELECT binding.account_id, role.key AS role_key
         FROM system_role_bindings binding
         INNER JOIN system_iam_roles role ON role.id = binding.role_id
         WHERE binding.account_id = ${accountId} AND binding.revoked_at IS NULL
         ORDER BY role.key`,
      ).all<RoleKeyRow>()

      if (!roleKeys.success) {
        return new Error("failed to read System AccountEntity roles")
      }

      return this.toView(row, roleKeys.results)
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to read System AccountEntity")
    }
  }

  async create(
    accountId: AccountId,
    now: Date,
    auditStatements: ReadonlyArray<D1PreparedStatement>,
  ): Promise<"created" | "conflict" | Error> {
    try {
      const statements = [
        toD1Statement(
          this.c.env.DB,
          accountChanges.registerAccount({ accountId: accountId, at: now.getTime() }),
        ),
        toD1Statement(
          this.c.env.DB,
          accountChanges.registerPrincipal({
            principalId: this.c.var.uuid(),
            accountId: accountId,
            at: now.getTime(),
          }),
        ),
        ...auditStatements,
      ]

      const executions = await this.c.env.DB.batch(statements)

      if (executions.length !== statements.length || executions.some((entry) => !entry.success)) {
        return new Error("System AccountEntity creation batch did not succeed")
      }

      return "created"
    } catch (caught) {
      if (caught instanceof Error && caught.message.toLowerCase().includes("unique")) {
        return "conflict"
      }

      return caught instanceof Error ? caught : new Error("failed to create System AccountEntity")
    }
  }

  async setStatus(
    input: Readonly<{
      actorAccountId: AccountId
      expected: Pick<
        SystemAccountCatalogView,
        "id" | "status" | "tokenVersion" | "createdAt" | "updatedAt"
      >
      status: AccountStatus
      now: Date
      auditStatements: ReadonlyArray<D1PreparedStatement>
    }>,
  ): Promise<SystemAccountStatusUpdate | Error> {
    const target = input.expected

    if (input.actorAccountId === target.id && input.status !== "active") {
      return "forbidden"
    }

    const changed = changeAccountAccessService.apply(
      {
        id: target.id,
        status: target.status,
        tokenVersion: target.tokenVersion,
        createdAt: target.createdAt,
        updatedAt: target.updatedAt,
      },
      input.status,
      input.now,
    )

    if (changed instanceof Error) {
      return changed
    }

    if (changed.tokenVersion === target.tokenVersion) {
      return "unchanged"
    }

    try {
      const statements = [
        this.prepareActorAccountGuard(input.actorAccountId, target.id),
        toD1Statement(
          this.c.env.DB,
          accountChanges.changeAccountStatus({
            accountId: target.id,
            status: changed.status,
            tokenVersion: changed.tokenVersion,
            updatedAt: changed.updatedAt.getTime(),
            previous: {
              status: target.status,
              tokenVersion: target.tokenVersion,
              updatedAt: target.updatedAt.getTime(),
            },
          }),
        ),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT CASE WHEN changes() = 1 THEN 1 ELSE json_extract('{}', 'system_account_status_conflict') END AS ok`,
        ),
        this.prepareLastRootGuard(),
        ...input.auditStatements,
      ]

      const executions = await this.c.env.DB.batch(statements)

      if (executions.length !== statements.length || executions.some((entry) => !entry.success)) {
        return new Error("System AccountEntity status batch did not succeed")
      }

      return "updated"
    } catch (caught) {
      if (caught instanceof Error && caught.message.includes("system_account_status_conflict")) {
        return "conflict"
      }

      if (caught instanceof Error && caught.message.includes("integer overflow")) {
        return "forbidden"
      }

      if (caught instanceof Error && caught.message.includes("malformed JSON")) {
        return "last_root"
      }

      return caught instanceof Error ? caught : new Error("failed to update System AccountEntity")
    }
  }

  private prepareActorAccountGuard(
    actorAccountId: AccountId,
    targetAccountId: AccountId,
  ): D1PreparedStatement {
    return toD1Statement(
      this.c.env.DB,
      sql`WITH actor_permissions AS (
         SELECT DISTINCT permission.permission_key AS key
         FROM system_accounts account
         INNER JOIN system_role_bindings binding ON binding.account_id = account.id
         INNER JOIN system_iam_role_permissions permission ON permission.role_id = binding.role_id
         WHERE account.id = ${actorAccountId}
           AND account.status = 'active'
           AND binding.resource_type IS NULL
           AND binding.revoked_at IS NULL
       ), target_permissions AS (
         SELECT DISTINCT permission.permission_key AS key
         FROM system_role_bindings binding
         INNER JOIN system_iam_role_permissions permission ON permission.role_id = binding.role_id
         WHERE binding.account_id = ${targetAccountId}
           AND binding.revoked_at IS NULL
       )
       SELECT CASE WHEN
         EXISTS (
           SELECT 1 FROM actor_permissions
           WHERE key IN ('system:admin', 'iam:write')
         )
         AND (
           EXISTS (SELECT 1 FROM actor_permissions WHERE key = 'system:admin')
           OR NOT EXISTS (
             SELECT 1 FROM target_permissions target
             WHERE NOT EXISTS (
               SELECT 1 FROM actor_permissions actor WHERE actor.key = target.key
             )
           )
         )
       THEN 1 ELSE abs(-9223372036854775808) END AS ok`,
    )
  }

  private prepareLastRootGuard(): D1PreparedStatement {
    return new SystemLastRootGuardAdapter(this.c).prepare({})
  }

  private toView(
    row: AccountRow,
    roleKeyRows: ReadonlyArray<RoleKeyRow>,
  ): SystemAccountCatalogView | Error {
    const accountId = zAccountId.safeParse(row.id)

    if (!accountId.success) {
      return new Error("System AccountEntity identifier is invalid")
    }

    if (row.status !== "active" && row.status !== "suspended" && row.status !== "locked") {
      return new Error("System AccountEntity status is invalid")
    }

    if (
      typeof row.token_version !== "number" ||
      !Number.isSafeInteger(row.token_version) ||
      row.token_version < 0
    ) {
      return new Error("System AccountEntity token version is invalid")
    }

    if (
      typeof row.created_at !== "number" ||
      typeof row.updated_at !== "number" ||
      !Number.isSafeInteger(row.created_at) ||
      !Number.isSafeInteger(row.updated_at)
    ) {
      return new Error("System AccountEntity timestamp is invalid")
    }

    return Object.freeze({
      id: accountId.data,
      status: row.status,
      tokenVersion: row.token_version,
      roleKeys: Object.freeze(
        roleKeyRows.filter((entry) => entry.account_id === row.id).map((entry) => entry.role_key),
      ),
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    })
  }
}
