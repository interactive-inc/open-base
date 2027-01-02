import { isAbortedByGuard } from "@open-base/core/lib/database/is-aborted-by-guard"
import type { AccountIdValue } from "@open-base/core/access/identity/domain/values/account-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { SystemPrincipalEntity } from "@open-base/core/access/identity/domain/entities/system-principal.entity"
import { SystemActorPrincipalGuardAdapter } from "@open-base/core/access/identity/infrastructure/adapters/system-actor-principal-guard.adapter"

type PrincipalRow = Readonly<{
  id: string
  account_id: string
  kind: unknown
  name: string
  connector_id: string | null
  revision: number
  created_at: number
  updated_at: number
}>

type FindSystemPrincipalProps =
  | Readonly<{ principalId: string; accountId?: never }>
  | Readonly<{ principalId?: never; accountId: string }>

/** Accountと分離したSystem Principalの分類・名称・Connector対応を保存する。 */
export class SystemPrincipalRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async findMany(
    query?: Readonly<{ accountIds: ReadonlyArray<string> }>,
  ): Promise<ReadonlyArray<SystemPrincipalEntity> | Error> {
    if (query?.accountIds.length === 0) {
      return []
    }

    try {
      const accountFilter =
        query === undefined
          ? sql.empty()
          : sql`WHERE account_id IN (SELECT value FROM json_each(${JSON.stringify([...new Set(query.accountIds)])}))`

      const result = await toD1Statement(
        this.c.env.DB,
        sql`SELECT id, account_id, kind, name, connector_id, revision, created_at, updated_at
         FROM system_principals
         ${accountFilter}
         ORDER BY kind, id`,
      ).all<PrincipalRow>()

      if (!result.success) {
        return new Error("failed to list System Principals")
      }

      const principals: Array<SystemPrincipalEntity> = []

      for (const row of result.results) {
        const principal = this.restore(row)

        if (principal instanceof Error) {
          return principal
        }

        principals.push(principal)
      }

      return Object.freeze(principals)
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to list System Principals")
    }
  }

  async find(props: FindSystemPrincipalProps): Promise<SystemPrincipalEntity | null | Error> {
    try {
      const row =
        props.principalId !== undefined
          ? await toD1Statement(
              this.c.env.DB,
              sql`SELECT id, account_id, kind, name, connector_id, revision, created_at, updated_at
         FROM system_principals
         WHERE id = ${props.principalId}
         LIMIT 1`,
            ).first<PrincipalRow>()
          : await toD1Statement(
              this.c.env.DB,
              sql`SELECT id, account_id, kind, name, connector_id, revision, created_at, updated_at
         FROM system_principals
         WHERE account_id = ${props.accountId}
         LIMIT 1`,
            ).first<PrincipalRow>()

      return row === null ? null : this.restore(row)
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to read System Principal")
    }
  }

  async create(
    principal: SystemPrincipalEntity,
    auditStatements: ReadonlyArray<D1PreparedStatement>,
    guard?: D1PreparedStatement,
  ): Promise<"created" | "conflict" | "forbidden" | Error> {
    try {
      const statements = [
        ...(guard ? [guard] : []),
        toD1Statement(
          this.c.env.DB,
          sql`INSERT INTO system_accounts (id, status, token_version, created_at, updated_at)
           VALUES (${principal.accountId}, 'active', 0, ${principal.createdAt.getTime()}, ${principal.createdAt.getTime()})`,
        ),
        toD1Statement(
          this.c.env.DB,
          sql`INSERT INTO system_principals
             (id, account_id, kind, name, connector_id, revision, created_at, updated_at)
           SELECT ${principal.id}, ${principal.accountId}, ${principal.kind}, ${principal.name}, ${principal.connectorId}, ${principal.revision}, ${principal.createdAt.getTime()}, ${principal.updatedAt.getTime()}
           WHERE ${principal.kind} <> 'human'
             AND (${principal.kind} <> 'connector' OR EXISTS (
               SELECT 1 FROM system_connectors WHERE id = ${principal.connectorId} AND status = 'active'
             ))`,
        ),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT CASE WHEN changes() = 1 THEN 1 ELSE abs(-9223372036854775808) END AS ok`,
        ),
        ...auditStatements,
        ...(guard ? [guard] : []),
      ]

      const results = await this.c.env.DB.batch(statements)

      if (results.length !== statements.length || results.some((result) => !result.success)) {
        return new Error("System Principal creation batch did not succeed")
      }

      return "created"
    } catch (caught) {
      if (isAbortedByGuard(caught, "system_read_authorization_changed", "causes")) {
        return "forbidden"
      }

      if (caught instanceof Error && caught.message.toLowerCase().includes("unique")) {
        return "conflict"
      }

      return caught instanceof Error ? caught : new Error("failed to create System Principal")
    }
  }

  async update(
    actorAccountId: AccountIdValue["value"],
    principal: SystemPrincipalEntity,
    expectedRevision: number,
    auditStatements: ReadonlyArray<D1PreparedStatement>,
    guard?: D1PreparedStatement,
  ): Promise<"updated" | "conflict" | "not_found" | "forbidden" | Error> {
    const current = await this.find({ principalId: principal.id })

    if (current === null) {
      return "not_found"
    }

    if (current instanceof Error) {
      return current
    }

    if (current.revision !== expectedRevision) {
      return "conflict"
    }

    try {
      const statements = [
        ...(guard ? [guard] : []),
        new SystemActorPrincipalGuardAdapter(this.c).prepare(actorAccountId, principal.id),
        toD1Statement(
          this.c.env.DB,
          sql`UPDATE system_principals
           SET name = ${principal.name}, revision = ${principal.revision}, updated_at = ${principal.updatedAt.getTime()}
           WHERE id = ${principal.id} AND revision = ${expectedRevision}`,
        ),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT CASE WHEN changes() = 1 THEN 1 ELSE json_extract('', '$') END AS ok`,
        ),
        ...auditStatements,
        ...(guard ? [guard] : []),
      ]

      const results = await this.c.env.DB.batch(statements)

      if (results.length !== statements.length || results.some((result) => !result.success)) {
        return new Error("System Principal update batch did not succeed")
      }

      return "updated"
    } catch (caught) {
      if (isAbortedByGuard(caught, "system_read_authorization_changed", "causes")) {
        return "forbidden"
      }

      if (caught instanceof Error && caught.message.includes("integer overflow")) {
        return "forbidden"
      }

      if (isAbortedByGuard(caught)) {
        return "conflict"
      }

      return caught instanceof Error ? caught : new Error("failed to update System Principal")
    }
  }

  private restore(row: PrincipalRow): SystemPrincipalEntity | Error {
    return SystemPrincipalEntity.create({
      id: row.id,
      accountId: row.account_id,
      kind: row.kind,
      name: row.name,
      connectorId: row.connector_id,
      revision: row.revision,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    })
  }
}
