import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { accountChanges } from "@open-base/core/database/statements/system/identity"
import { SystemPasskeyEnrollment } from "@open-base/core/system/identity/interface/operations/system-passkey-enrollment"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import type { SystemAuditEventValue } from "@open-base/core/system/audit/domain/values/system-audit-event.value"
import type { AccountId } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { IdentityId } from "@open-base/core/system/identity/domain/values/identity-id.value"
import type { IdentitySubjectValue } from "@open-base/core/system/identity/domain/values/identity-subject.value"
import type { RoleBindingEntity } from "@open-base/core/system/authorization/domain/entities/role-binding.entity"
import { z } from "zod"

const zIdentityId = z.uuid().brand<"IdentityId">()

const zAccountId = z.uuid().brand<"AccountId">()

const roleBindingIdSchema = z.uuid().brand<"RoleBindingId">()

type RootRoleRow = Readonly<{ id: string }>

type CompletedBootstrapRow = Readonly<{
  account_id: string
  identity_id: string
  root_binding_id: string
  email: string
}>

const SYSTEM_ROOT_PERMISSION_KEYS = ["iam:read", "iam:write", "system:admin"] as const

type SystemRootBootstrapWrite = Readonly<{
  accountId: AccountId
  identityId: IdentityId
  identitySubject: IdentitySubjectValue["value"]
  email: string
  passwordHash: string | null
  identityProvider: "password" | "passkey" | "oidc"
  rootBindingId: RoleBindingEntity["id"]
  occurredAt: Date
  auditEvent: SystemAuditEventValue<AccountId>
}>

type SystemRootBootstrapAdapterResult =
  | Readonly<{
      kind: "created"
      enrollment: Readonly<{ token: string; expiresAt: Date }> | null
      accountId: AccountId
      identityId: IdentityId
      rootBindingId: RoleBindingEntity["id"]
      email: string
    }>
  | Readonly<{
      kind: "already_initialized"
      accountId: AccountId | null
      identityId: IdentityId | null
      rootBindingId: RoleBindingEntity["id"] | null
      email: string | null
      state: "complete" | "account_exists_without_bootstrap_state"
    }>

/** canonical system_* tableだけへroot bootstrapを原子的に保存するD1 adapter。 */
export class D1SystemRootBootstrapAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async bootstrap(
    write: SystemRootBootstrapWrite,
  ): Promise<SystemRootBootstrapAdapterResult | Error> {
    const existing = await this.readExistingState()

    if (existing instanceof Error || existing !== null) {
      return existing ?? new Error("unreachable")
    }

    const accountExists = await this.hasAnyAccount()

    if (accountExists instanceof Error) {
      return accountExists
    }

    if (accountExists) {
      return this.accountExistsWithoutBootstrapState()
    }

    const role = await this.resolveRootRole()

    if (role instanceof Error) {
      return role
    }

    const enrollment =
      write.identityProvider === "passkey"
        ? await new SystemPasskeyEnrollment(this.c).prepare({
            accountId: write.accountId,
            identityId: write.identityId,
            reason: "bootstrap",
            issuedByAccountId: null,
            now: write.occurredAt,
          })
        : null

    if (enrollment instanceof Error) {
      return enrollment
    }

    const database = this.c.env.DB
    const statements: D1PreparedStatement[] = []

    if (role.create) {
      statements.push(
        toD1Statement(
          database,
          sql`INSERT INTO system_iam_roles
               (id, key, kind, name, description, created_at, updated_at)
             VALUES (${role.id}, 'system:root', 'managed', 'System root',
                     'System全体を管理する初期root role', ${write.occurredAt.getTime()}, ${write.occurredAt.getTime()})`,
        ),
        ...SYSTEM_ROOT_PERMISSION_KEYS.map((permissionKey) =>
          toD1Statement(
            database,
            sql`INSERT INTO system_iam_role_permissions (role_id, permission_key)
               VALUES (${role.id}, ${permissionKey})`,
          ),
        ),
      )
    }

    statements.push(
      toD1Statement(
        database,
        accountChanges.bootstrapAccount({
          accountId: write.accountId,
          at: write.occurredAt.getTime(),
        }),
      ),
      toD1Statement(
        database,
        sql`SELECT CASE WHEN changes() = 1 THEN 1 ELSE json_extract('', '$') END AS ok`,
      ),
      toD1Statement(
        database,
        accountChanges.provisionHumanPrincipal({
          principalId: this.c.var.uuid(),
          accountId: write.accountId,
          name: write.email,
          at: write.occurredAt.getTime(),
        }),
      ),
      toD1Statement(
        database,
        accountChanges.provisionIdentity({
          id: write.identityId,
          accountId: write.accountId,
          subject: write.identitySubject,
          createdAt: write.occurredAt.getTime(),
          provider: write.identityProvider,
          activatedAt: write.identityProvider === "passkey" ? null : write.occurredAt.getTime(),
        }),
      ),
      toD1Statement(
        database,
        accountChanges.attachIdentityProfile({
          identityId: write.identityId,
          email: write.email,
          updatedAt: write.occurredAt.getTime(),
        }),
      ),
      ...(write.passwordHash === null
        ? []
        : [
            toD1Statement(
              database,
              accountChanges.storePassword({
                identityId: write.identityId,
                passwordHash: write.passwordHash,
                at: write.occurredAt.getTime(),
              }),
            ),
          ]),
      toD1Statement(
        database,
        sql`INSERT INTO system_role_bindings
             (id, account_id, role_id, resource_type, resource_id, created_at, revoked_at)
           VALUES (${write.rootBindingId}, ${write.accountId}, ${role.id}, NULL, NULL, ${write.occurredAt.getTime()}, NULL)`,
      ),
      toD1Statement(
        database,
        sql`INSERT INTO system_bootstrap_state
             (singleton, completed_by_account_id, root_binding_id, completed_at)
           VALUES (1, ${write.accountId}, ${write.rootBindingId}, ${write.occurredAt.getTime()})`,
      ),
      ...new SystemAuditWriter(this.c).prepareAppend(write.auditEvent),
      ...(enrollment?.statements ?? []),
    )

    try {
      const results = await database.batch(statements)

      if (results.length !== statements.length || results.some((result) => !result.success)) {
        return new Error("System root bootstrap batch did not succeed")
      }
    } catch (caught) {
      const raced = await this.readExistingState()

      if (raced instanceof Error || raced !== null) {
        return raced ?? new Error("unreachable")
      }

      const racedAccount = await this.hasAnyAccount()

      if (racedAccount instanceof Error) {
        return racedAccount
      }

      if (racedAccount) {
        return this.accountExistsWithoutBootstrapState()
      }

      return caught instanceof Error ? caught : new Error("System root bootstrap failed")
    }

    return Object.freeze({
      kind: "created" as const,
      enrollment:
        enrollment === null ? null : { token: enrollment.token, expiresAt: enrollment.expiresAt },
      accountId: write.accountId,
      identityId: write.identityId,
      rootBindingId: write.rootBindingId,
      email: write.email,
    })
  }

  private async resolveRootRole(): Promise<Readonly<{ id: string; create: boolean }> | Error> {
    try {
      const result = await toD1Statement(
        this.c.env.DB,
        sql`SELECT role.id
         FROM system_iam_roles role
         INNER JOIN system_iam_role_permissions permission ON permission.role_id = role.id
         WHERE role.kind = 'managed' AND permission.permission_key = 'system:admin'
         ORDER BY CASE WHEN role.key = 'system:root' THEN 0 ELSE 1 END, role.key, role.id
         LIMIT 2`,
      ).all<RootRoleRow>()

      if (!result.success) {
        return new Error("failed to resolve System root role")
      }

      if (result.results.length > 1) {
        return new Error("multiple managed System root roles exist")
      }

      const existing = result.results.at(0)

      return existing === undefined
        ? { id: this.c.var.uuid(), create: true }
        : { id: existing.id, create: false }
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to resolve System root role")
    }
  }

  private async readExistingState(): Promise<SystemRootBootstrapAdapterResult | null | Error> {
    try {
      const result = await toD1Statement(
        this.c.env.DB,
        sql`SELECT state.completed_by_account_id AS account_id,
                state.root_binding_id AS root_binding_id,
                identity.id AS identity_id,
                profile.email AS email
         FROM system_bootstrap_state state
         INNER JOIN system_identity_bindings identity
           ON identity.account_id = state.completed_by_account_id
          AND identity.provider IN ('password', 'passkey', 'oidc')
          AND identity.revoked_at IS NULL
         INNER JOIN system_identity_profiles profile
           ON profile.identity_id = identity.id
          AND profile.email IS NOT NULL
         WHERE state.singleton = 1
         ORDER BY identity.created_at, identity.id
         LIMIT 1`,
      ).all<CompletedBootstrapRow>()

      if (!result.success) {
        return new Error("failed to read System bootstrap state")
      }

      if (result.results.length === 0) {
        return null
      }

      const row = result.results[0]!
      const accountId = zAccountId.safeParse(row.account_id)
      const identityId = zIdentityId.safeParse(row.identity_id)
      const rootBindingId = roleBindingIdSchema.safeParse(row.root_binding_id)

      if (!accountId.success || !identityId.success || !rootBindingId.success) {
        return new Error("System bootstrap state contains invalid identifiers")
      }

      return Object.freeze({
        kind: "already_initialized" as const,
        accountId: accountId.data,
        identityId: identityId.data,
        rootBindingId: rootBindingId.data,
        email: row.email,
        state: "complete" as const,
      })
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to read System bootstrap state")
    }
  }

  private async hasAnyAccount(): Promise<boolean | Error> {
    try {
      const accountId = await toD1Statement(
        this.c.env.DB,
        sql`SELECT id FROM system_accounts WHERE id <> 'system:migration' LIMIT 1`,
      ).first<string>("id")

      return accountId !== null
    } catch (caught) {
      return caught instanceof Error
        ? caught
        : new Error("failed to read System AccountEntity state")
    }
  }

  private accountExistsWithoutBootstrapState(): SystemRootBootstrapAdapterResult {
    return Object.freeze({
      kind: "already_initialized" as const,
      accountId: null,
      identityId: null,
      rootBindingId: null,
      email: null,
      state: "account_exists_without_bootstrap_state" as const,
    })
  }
}
