import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { IdentityIdValue } from "@open-base/core/system/identity/domain/values/identity-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { accountChanges } from "@open-base/core/database/statements/system/identity"
import { RestoreIdentityBindingSnapshotService } from "@open-base/core/system/identity/domain/services/restore-identity-binding-snapshot.service"
import { SystemLastRootGuardAdapter } from "@open-base/core/system/authorization/infrastructure/adapters/system-last-root-guard.adapter"
import { CheckActorAccountCoverage } from "@open-base/core/system/authorization/interface/queries/check-actor-account-coverage"

const restoreIdentityBindingSnapshotService = new RestoreIdentityBindingSnapshotService()

type IdentityBindingSnapshot = Exclude<
  ReturnType<RestoreIdentityBindingSnapshotService["restore"]>,
  Error
>

type IdentityRow = Readonly<{
  id: unknown
  account_id: unknown
  provider: unknown
  subject: unknown
  email: unknown
  email_verified: unknown
  last_used_at: unknown
  created_at: unknown
  activated_at: unknown
  revoked_at: unknown
}>

type AccountEmailRow = Readonly<{
  account_id: AccountIdValue["value"]
  email: string
}>

const ACCOUNT_EMAIL_QUERY_CHUNK_SIZE = 50

type SystemIdentityCatalogView = Readonly<{
  binding: IdentityBindingSnapshot
  email: string | null
  isEmailVerified: boolean
  lastUsedAt: Date | null
}>

type SystemIdentityMutation =
  | "created"
  | "revoked"
  | "not_found"
  | "conflict"
  | "forbidden"
  | "last_active_identity"
  | "last_root"

type CreateProps = Readonly<{
  actorAccountId: AccountIdValue["value"]
  binding: IdentityBindingSnapshot
  email: string | null
  isEmailVerified: boolean
  passwordHash: string | null
  auditStatements: ReadonlyArray<D1PreparedStatement>
}>

type RevokeProps = Readonly<{
  actorAccountId: AccountIdValue["value"]
  identity: SystemIdentityCatalogView
  now: Date
  auditStatements: ReadonlyArray<D1PreparedStatement>
}>

/** Accountのlogin Identityとcredential projectionをCompanyなしで保存する。 */
export class SystemIdentityCatalogRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async findMany(
    accountId: AccountIdValue["value"],
  ): Promise<ReadonlyArray<SystemIdentityCatalogView> | Error> {
    try {
      const rows = await toD1Statement(
        this.c.env.DB,
        sql`SELECT identity.id, identity.account_id, identity.provider, identity.subject,
                identity.created_at, identity.activated_at, identity.revoked_at,
                profile.email, profile.email_verified, profile.last_used_at
         FROM system_identity_bindings identity
         LEFT JOIN system_identity_profiles profile ON profile.identity_id = identity.id
         WHERE identity.account_id = ${accountId}
         ORDER BY identity.created_at, identity.id`,
      ).all<IdentityRow>()

      if (!rows.success) {
        return new Error("failed to list System Identities")
      }

      const identities: Array<SystemIdentityCatalogView> = []

      for (const row of rows.results) {
        const identity = this.toView(row)

        if (identity instanceof Error) {
          return identity
        }

        identities.push(identity)
      }

      return Object.freeze(identities)
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to list System Identities")
    }
  }

  /** Accountごとに有効なIdentityから優先度が最も高いemailを1件返す。 */
  async primaryEmailsForAccounts(
    accountIds: ReadonlyArray<AccountIdValue["value"]>,
  ): Promise<ReadonlyMap<AccountIdValue["value"], string> | Error> {
    const emails = new Map<AccountIdValue["value"], string>()

    try {
      for (let index = 0; index < accountIds.length; index += ACCOUNT_EMAIL_QUERY_CHUNK_SIZE) {
        const chunk = accountIds.slice(index, index + ACCOUNT_EMAIL_QUERY_CHUNK_SIZE)

        const rows = await toD1Statement(
          this.c.env.DB,
          sql`SELECT binding.account_id, profile.email
             FROM system_identity_bindings AS binding
             INNER JOIN system_identity_profiles AS profile ON profile.identity_id = binding.id
            WHERE binding.account_id IN (SELECT value FROM json_each(${JSON.stringify(chunk)}))
              AND binding.activated_at IS NOT NULL
              AND binding.revoked_at IS NULL
              AND profile.email IS NOT NULL
            ORDER BY binding.account_id,
                     profile.email_verified DESC,
                     profile.last_used_at DESC,
                     binding.created_at,
                     binding.id`,
        ).all<AccountEmailRow>()

        if (!rows.success) {
          return new Error("failed to list System Identity emails")
        }

        for (const row of rows.results) {
          if (!emails.has(row.account_id)) {
            emails.set(row.account_id, row.email)
          }
        }
      }

      return emails
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to list System Identity emails")
    }
  }

  async find(
    identityId: IdentityIdValue["value"],
  ): Promise<SystemIdentityCatalogView | null | Error> {
    try {
      const row = await toD1Statement(
        this.c.env.DB,
        sql`SELECT identity.id, identity.account_id, identity.provider, identity.subject,
                identity.created_at, identity.activated_at, identity.revoked_at,
                profile.email, profile.email_verified, profile.last_used_at
         FROM system_identity_bindings identity
         LEFT JOIN system_identity_profiles profile ON profile.identity_id = identity.id
         WHERE identity.id = ${identityId}
         LIMIT 1`,
      ).first<IdentityRow>()

      if (row === null) {
        return null
      }

      return this.toView(row)
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to read System Identity")
    }
  }

  async create(props: CreateProps): Promise<SystemIdentityMutation | Error> {
    if (props.binding.provider === "password" && props.passwordHash === null) {
      return "conflict"
    }

    if (props.binding.provider !== "password" && props.passwordHash !== null) {
      return "conflict"
    }

    try {
      const statements = [
        this.prepareActorAccountGuard(props.actorAccountId, props.binding.accountId),
        toD1Statement(
          this.c.env.DB,
          accountChanges.registerIdentity({
            id: props.binding.id,
            accountId: props.binding.accountId,
            provider: props.binding.provider,
            subject: props.binding.subject,
            createdAt: props.binding.createdAt.getTime(),
            activatedAt: props.binding.activatedAt?.getTime() ?? null,
          }),
        ),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT CASE WHEN changes() = 1 THEN 1 ELSE json_extract('', '$') END AS ok`,
        ),
        toD1Statement(
          this.c.env.DB,
          accountChanges.registerIdentityProfile({
            identityId: props.binding.id,
            email: props.email,
            emailVerified: props.isEmailVerified ? 1 : 0,
            updatedAt: props.binding.createdAt.getTime(),
          }),
        ),
        ...(props.passwordHash === null
          ? []
          : [
              toD1Statement(
                this.c.env.DB,
                accountChanges.storePassword({
                  identityId: props.binding.id,
                  passwordHash: props.passwordHash,
                  at: props.binding.createdAt.getTime(),
                }),
              ),
            ]),
        toD1Statement(
          this.c.env.DB,
          accountChanges.incrementTokenVersion({
            accountId: props.binding.accountId,
            at: props.binding.createdAt.getTime(),
          }),
        ),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT CASE WHEN changes() = 1 THEN 1 ELSE json_extract('', '$') END AS ok`,
        ),
        ...props.auditStatements,
      ]

      const executions = await this.c.env.DB.batch(statements)

      if (executions.length !== statements.length || executions.some((entry) => !entry.success)) {
        return new Error("System Identity creation batch did not succeed")
      }

      return "created"
    } catch (caught) {
      if (caught instanceof Error && caught.message.includes("integer overflow")) {
        return "forbidden"
      }

      if (
        caught instanceof Error &&
        (caught.message.includes("malformed JSON") ||
          caught.message.toLowerCase().includes("unique"))
      ) {
        return "conflict"
      }

      return caught instanceof Error ? caught : new Error("failed to create System Identity")
    }
  }

  async revoke(props: RevokeProps): Promise<SystemIdentityMutation | Error> {
    if (props.identity.binding.state === "revoked") {
      return "not_found"
    }

    try {
      const statements = [
        this.prepareActorAccountGuard(props.actorAccountId, props.identity.binding.accountId),
        ...(props.identity.binding.state === "active"
          ? [this.prepareAdditionalActiveIdentityGuard(props.identity.binding)]
          : []),
        toD1Statement(
          this.c.env.DB,
          accountChanges.revokeIdentity({
            identityId: props.identity.binding.id,
            revokedAt: props.now.getTime(),
          }),
        ),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT CASE WHEN changes() = 1 THEN 1 ELSE json_extract('', '$') END AS ok`,
        ),
        toD1Statement(
          this.c.env.DB,
          accountChanges.deletePassword({ identityId: props.identity.binding.id }),
        ),
        toD1Statement(
          this.c.env.DB,
          accountChanges.incrementTokenVersion({
            accountId: props.identity.binding.accountId,
            at: props.now.getTime(),
          }),
        ),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT CASE WHEN changes() = 1 THEN 1 ELSE json_extract('', '$') END AS ok`,
        ),
        this.prepareLastRootGuard(props.identity.binding.accountId),
        ...props.auditStatements,
      ]

      const executions = await this.c.env.DB.batch(statements)

      if (executions.length !== statements.length || executions.some((entry) => !entry.success)) {
        return new Error("System Identity revocation batch did not succeed")
      }

      return "revoked"
    } catch (caught) {
      if (caught instanceof Error && caught.message.includes("integer overflow")) {
        return "forbidden"
      }

      if (caught instanceof Error && caught.message.includes("malformed JSON")) {
        const identities = await this.findMany(props.identity.binding.accountId)

        if (identities instanceof Error) {
          return identities
        }

        const activeCount = identities.filter((entry) => entry.binding.state === "active").length

        if (activeCount <= 1) {
          return "last_active_identity"
        }

        return "last_root"
      }

      return caught instanceof Error ? caught : new Error("failed to revoke System Identity")
    }
  }

  private prepareActorAccountGuard(
    actorAccountId: AccountIdValue["value"],
    targetAccountId: AccountIdValue["value"],
  ): D1PreparedStatement {
    return new CheckActorAccountCoverage(this.c).prepare(actorAccountId, targetAccountId)
  }

  private prepareAdditionalActiveIdentityGuard(
    binding: IdentityBindingSnapshot,
  ): D1PreparedStatement {
    return toD1Statement(
      this.c.env.DB,
      sql`SELECT CASE WHEN EXISTS (
         SELECT 1 FROM system_identity_bindings
         WHERE account_id = ${binding.accountId}
           AND id <> ${binding.id}
           AND activated_at IS NOT NULL
           AND revoked_at IS NULL
       ) THEN 1 ELSE json_extract('', '$') END AS ok`,
    )
  }

  private prepareLastRootGuard(targetAccountId: AccountIdValue["value"]): D1PreparedStatement {
    return new SystemLastRootGuardAdapter(this.c).prepare({
      targetAccountId,
    })
  }

  private toView(row: IdentityRow): SystemIdentityCatalogView | Error {
    const binding = restoreIdentityBindingSnapshotService.restore({
      id: row.id,
      accountId: row.account_id,
      provider: row.provider,
      subject: row.subject,
      createdAt: typeof row.created_at === "number" ? new Date(row.created_at) : row.created_at,
      activatedAt:
        row.activated_at === null
          ? null
          : typeof row.activated_at === "number"
            ? new Date(row.activated_at)
            : row.activated_at,
      revokedAt:
        row.revoked_at === null
          ? null
          : typeof row.revoked_at === "number"
            ? new Date(row.revoked_at)
            : row.revoked_at,
    })

    if (binding instanceof Error) {
      return binding
    }

    if (row.email !== null && typeof row.email !== "string") {
      return new Error("System Identity email is invalid")
    }

    if (row.email_verified !== 0 && row.email_verified !== 1) {
      return new Error("System Identity email verification state is invalid")
    }

    if (row.last_used_at !== null && typeof row.last_used_at !== "number") {
      return new Error("System Identity last-use time is invalid")
    }

    return Object.freeze({
      binding,
      email: row.email,
      isEmailVerified: row.email_verified === 1,
      lastUsedAt: row.last_used_at === null ? null : new Date(row.last_used_at),
    })
  }
}
