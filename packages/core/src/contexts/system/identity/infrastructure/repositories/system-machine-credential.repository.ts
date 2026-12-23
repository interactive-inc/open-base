import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { AccountId } from "@open-base/core/system/identity/domain/values/account-id.value"
import { SystemMachineCredentialEntity } from "@open-base/core/system/identity/domain/entities/system-machine-credential.entity"
import { SystemActorPrincipalGuardAdapter } from "@open-base/core/system/identity/infrastructure/adapters/system-actor-principal-guard.adapter"
import { z } from "zod"

const zAccountId = z.uuid().brand<"AccountId">()

type CredentialRow = Readonly<{
  id: string
  principal_id: string
  name: string
  secret_hash: string
  status: unknown
  created_at: number
  updated_at: number
  expires_at: number | null
  last_used_at: number | null
  revoked_at: number | null
}>

type AuthenticationRow = CredentialRow &
  Readonly<{
    account_id: string
    token_version: number
    account_status: string
    principal_kind: string
    connector_status: string | null
  }>

type SystemMachineAuthentication =
  | Readonly<{
      kind: "authenticated"
      accountId: AccountId
      tokenVersion: number
      credentialId: string
    }>
  | Readonly<{ kind: "rejected" }>

/** raw secretを保存せず、機械Principalのcredential lifecycleを原子的に保存する。 */
export class SystemMachineCredentialRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async findMany(
    principalId: string,
  ): Promise<ReadonlyArray<SystemMachineCredentialEntity> | Error> {
    try {
      const result = await toD1Statement(
        this.c.env.DB,
        sql`SELECT id, principal_id, name, secret_hash, status, created_at, updated_at,
                expires_at, last_used_at, revoked_at
         FROM system_machine_credentials
         WHERE principal_id = ${principalId}
         ORDER BY created_at, id`,
      ).all<CredentialRow>()

      if (!result.success) {
        return new Error("failed to list System machine credentials")
      }

      const credentials: Array<SystemMachineCredentialEntity> = []

      for (const row of result.results) {
        const credential = this.restore(row)

        if (credential instanceof Error) {
          return credential
        }

        credentials.push(credential)
      }

      return Object.freeze(credentials)
    } catch (caught) {
      return caught instanceof Error
        ? caught
        : new Error("failed to list System machine credentials")
    }
  }

  /**
   * credentialの追加は対象Principalとして認証する手段の付与なので、Role Bindingの付与と同じ上限を課す。
   * 操作者がsystem:adminでなければ、対象Accountの全Bindingの権限をglobalで保有している必要がある。
   * 事前読取ではなく保存batchの中で照合し、読取後の昇格・失効でもcredentialと監査を残さない。
   */
  async create(
    actorAccountId: AccountId,
    credential: SystemMachineCredentialEntity,
    auditStatements: ReadonlyArray<D1PreparedStatement>,
  ): Promise<"created" | "conflict" | "forbidden" | Error> {
    try {
      const statements = [
        new SystemActorPrincipalGuardAdapter(this.c).prepare(
          actorAccountId,
          credential.principalId,
        ),
        toD1Statement(
          this.c.env.DB,
          sql`INSERT INTO system_machine_credentials
             (id, principal_id, name, secret_hash, status, created_at, updated_at,
              expires_at, last_used_at, revoked_at)
           VALUES (${credential.id}, ${credential.principalId}, ${credential.name}, ${credential.secretHash}, ${credential.status}, ${credential.createdAt.getTime()}, ${credential.updatedAt.getTime()}, ${credential.expiresAt?.getTime() ?? null}, ${credential.lastUsedAt?.getTime() ?? null}, ${credential.revokedAt?.getTime() ?? null})`,
        ),
        ...auditStatements,
      ]

      const results = await this.c.env.DB.batch(statements)

      if (results.length !== statements.length || results.some((result) => !result.success)) {
        return new Error("System machine credential creation batch did not succeed")
      }

      return "created"
    } catch (caught) {
      if (caught instanceof Error && caught.message.includes("integer overflow")) {
        return "forbidden"
      }

      if (caught instanceof Error && caught.message.toLowerCase().includes("unique")) {
        return "conflict"
      }

      return caught instanceof Error
        ? caught
        : new Error("failed to create System machine credential")
    }
  }

  async authenticate(
    credentialId: string,
    secretHash: string,
    now: Date,
    prepareAuditStatements: (accountId: AccountId) => ReadonlyArray<D1PreparedStatement> | Error,
  ): Promise<SystemMachineAuthentication | Error> {
    try {
      const row = await toD1Statement(
        this.c.env.DB,
        sql`SELECT credential.id, credential.principal_id, credential.name, credential.secret_hash,
                credential.status, credential.created_at, credential.updated_at,
                credential.expires_at, credential.last_used_at, credential.revoked_at,
                principal.account_id, principal.kind AS principal_kind,
                connector.status AS connector_status,
                account.token_version, account.status AS account_status
         FROM system_machine_credentials AS credential
         INNER JOIN system_principals AS principal ON principal.id = credential.principal_id
         INNER JOIN system_accounts AS account ON account.id = principal.account_id
         LEFT JOIN system_connectors AS connector ON connector.id = principal.connector_id
         WHERE credential.id = ${credentialId} AND credential.secret_hash = ${secretHash}
         LIMIT 1`,
      ).first<AuthenticationRow>()

      if (
        row === null ||
        row.account_status !== "active" ||
        !["agent", "service", "connector"].includes(row.principal_kind) ||
        !Number.isSafeInteger(row.token_version) ||
        row.token_version < 0 ||
        (row.principal_kind === "connector" && row.connector_status !== "active")
      ) {
        return Object.freeze({ kind: "rejected" as const })
      }

      const accountId = zAccountId.safeParse(row.account_id)

      if (!accountId.success) {
        return new Error("System machine Account ID is invalid")
      }

      const credential = this.restore(row)

      if (credential instanceof Error) {
        return credential
      }

      const used = credential.recordUse(now)

      if (used instanceof Error) {
        return Object.freeze({ kind: "rejected" as const })
      }

      const auditStatements = prepareAuditStatements(accountId.data)

      if (auditStatements instanceof Error) {
        return auditStatements
      }

      const usedAt = now.getTime()

      const statements = [
        /**
         * 利用時刻（updated_at）の一致は条件にしない。並行した別の正しい認証が利用時刻を進めただけで
         * 後続の認証を 401 にしてしまう。失効・期限・Account・Connector は保存の時点で確かめ、
         * secret と失効の不可逆性は trigger が守る。利用時刻は大きい方へ進める。
         */
        toD1Statement(
          this.c.env.DB,
          sql`UPDATE system_machine_credentials
           SET updated_at = max(updated_at, ${usedAt}),
               last_used_at = max(coalesce(last_used_at, ${usedAt}), ${usedAt})
           WHERE id = ${credential.id} AND status = 'active'
             AND created_at <= ${usedAt} AND (expires_at IS NULL OR expires_at > ${usedAt})
             AND EXISTS (
               SELECT 1 FROM system_principals AS principal
               INNER JOIN system_accounts AS account ON account.id = principal.account_id
               LEFT JOIN system_connectors AS connector ON connector.id = principal.connector_id
               WHERE principal.id = system_machine_credentials.principal_id
                 AND principal.account_id = ${accountId.data} AND account.status = 'active'
                 AND account.token_version = ${row.token_version}
                 AND principal.kind IN ('agent', 'service', 'connector')
                 AND (principal.kind <> 'connector' OR connector.status = 'active')
             )`,
        ),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT CASE WHEN changes() = 1 THEN 1 ELSE abs(-9223372036854775808) END AS ok`,
        ),
        ...auditStatements,
      ]

      const results = await this.c.env.DB.batch(statements)

      if (results.length !== statements.length || results.some((result) => !result.success)) {
        return new Error("System machine authentication batch did not succeed")
      }

      return Object.freeze({
        kind: "authenticated" as const,
        accountId: accountId.data,
        tokenVersion: row.token_version,
        credentialId: credential.id,
      })
    } catch (caught) {
      if (caught instanceof Error && caught.message.includes("integer overflow")) {
        return Object.freeze({ kind: "rejected" as const })
      }

      return caught instanceof Error ? caught : new Error("failed to authenticate System machine")
    }
  }

  async revoke(
    actorAccountId: AccountId,
    principalId: string,
    credentialId: string,
    now: Date,
    auditStatements: ReadonlyArray<D1PreparedStatement>,
  ): Promise<"revoked" | "unchanged" | "not_found" | "forbidden" | Error> {
    try {
      const row = await toD1Statement(
        this.c.env.DB,
        sql`SELECT id, principal_id, name, secret_hash, status, created_at, updated_at,
                expires_at, last_used_at, revoked_at
         FROM system_machine_credentials
         WHERE id = ${credentialId} AND principal_id = ${principalId}
         LIMIT 1`,
      ).first<CredentialRow>()

      if (row === null) {
        return "not_found"
      }

      const credential = this.restore(row)

      if (credential instanceof Error) {
        return credential
      }

      const revoked = credential.revoke(now)

      if (revoked instanceof Error) {
        return revoked
      }

      if (revoked === credential) {
        return "unchanged"
      }

      const revokedAt = now.getTime()

      const statements = [
        new SystemActorPrincipalGuardAdapter(this.c).prepare(actorAccountId, principalId),
        toD1Statement(
          this.c.env.DB,
          sql`UPDATE system_machine_credentials
           SET status = 'revoked', updated_at = max(updated_at, ${revokedAt}), revoked_at = max(updated_at, ${revokedAt})
           WHERE id = ${credential.id} AND principal_id = ${principalId} AND status = 'active'`,
        ),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT CASE WHEN changes() = 1 THEN 1 ELSE json_extract('{}', 'machine_credential_revoke_changed') END AS ok`,
        ),
        ...auditStatements,
      ]

      const results = await this.c.env.DB.batch(statements)

      if (results.length !== statements.length || results.some((result) => !result.success)) {
        return new Error("System machine credential revocation batch did not succeed")
      }

      return "revoked"
    } catch (caught) {
      if (caught instanceof Error && caught.message.includes("integer overflow")) {
        return "forbidden"
      }

      if (this.isRevocationConflict(caught)) {
        const concurrent = await toD1Statement(
          this.c.env.DB,
          sql`SELECT id FROM system_machine_credentials WHERE id = ${credentialId} AND principal_id = ${principalId} AND status = 'revoked'`,
        )
          .first<{ id: string }>()
          .catch(() => null)

        if (concurrent !== null) {
          return "unchanged"
        }
      }

      return caught instanceof Error
        ? caught
        : new Error("failed to revoke System machine credential")
    }
  }

  private isRevocationConflict(cause: unknown): boolean {
    const visited = new Set<Error>()

    for (let error = cause; error instanceof Error && !visited.has(error); error = error.cause) {
      if (
        /(?:bad JSON path:|JSON path error near)\s*['"]machine_credential_revoke_changed['"]/i.test(
          error.message,
        )
      ) {
        return true
      }

      visited.add(error)
    }

    return false
  }

  private restore(row: CredentialRow): SystemMachineCredentialEntity | Error {
    return SystemMachineCredentialEntity.create({
      id: row.id,
      principalId: row.principal_id,
      name: row.name,
      secretHash: row.secret_hash,
      status: row.status,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
      expiresAt: row.expires_at === null ? null : new Date(row.expires_at),
      lastUsedAt: row.last_used_at === null ? null : new Date(row.last_used_at),
      revokedAt: row.revoked_at === null ? null : new Date(row.revoked_at),
    })
  }
}
