import type { IdentityId } from "@open-base/core/system/identity/lib/authentication/identity-id"
import type { IdentitySubject } from "@open-base/core/system/identity/lib/authentication/identity-subject"
import type { RoleBindingId } from "@open-base/core/system/authorization/lib/access/role-binding"
import type { SystemAuditEventProps } from "@open-base/core/system/audit/lib/events/audit-event"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import type { InvalidSystemPasswordReason } from "@open-base/core/system/identity/domain/errors"
import {
  type AccountId,
  zAccountId,
} from "@open-base/core/system/identity/lib/authentication/account-id"
import { SystemPasswordValue } from "@open-base/core/system/identity/domain/values/auth/system-password.value"
import { zIdentityId } from "@open-base/core/system/identity/lib/authentication/identity-id"
import {
  identitySubjectSchema,
  restoreIdentitySubject,
} from "@open-base/core/system/identity/lib/authentication/identity-subject"
import { roleBindingIdSchema } from "@open-base/core/system/authorization/lib/access/role-binding"

type SystemRootBootstrapWrite = Readonly<{
  accountId: AccountId
  identityId: IdentityId
  identitySubject: IdentitySubject
  email: string
  passwordHash: string | null
  identityProvider: "password" | "passkey" | "oidc"
  rootBindingId: RoleBindingId
  occurredAt: Date
  auditEvent: SystemAuditEventProps<AccountId>
}>

type SystemRootBootstrapAdapterResult =
  | Readonly<{
      kind: "created"
      enrollment: Readonly<{
        token: string
        expiresAt: Date
      }> | null
      accountId: AccountId
      identityId: IdentityId
      rootBindingId: RoleBindingId
      email: string
    }>
  | Readonly<{
      kind: "already_initialized"
      accountId: AccountId | null
      identityId: IdentityId | null
      rootBindingId: RoleBindingId | null
      email: string | null
      state: "complete" | "account_exists_without_bootstrap_state"
    }>

export type SystemPasswordHasher = Readonly<{
  hash: (password: string) => Promise<string | Error>
}>

type Deps = Readonly<{
  passwordHasher: SystemPasswordHasher
  rootBootstrapAdapter: Readonly<{
    bootstrap: (
      write: SystemRootBootstrapWrite,
    ) => Promise<SystemRootBootstrapAdapterResult | Error>
  }>
}>

type Props = Readonly<{ email: string; now: Date }> &
  (
    | Readonly<{ method?: "password"; password: string }>
    | Readonly<{ method: "passkey" }>
    | Readonly<{ method: "oidc"; oidcSubject: string }>
  )

export type BootstrapSystemRootCommand = Props

type BootstrapSystemRootResult =
  | SystemRootBootstrapAdapterResult
  | Readonly<{
      kind: "invalid_input"
      reason: "invalid_email" | "invalid_time" | "invalid_subject" | InvalidSystemPasswordReason
    }>

/** AccountEntity・Identity・credential・root binding・監査をCompanyなしで初期化する。 */
export class BootstrapSystemRoot {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<BootstrapSystemRootResult | Error> {
    if (!Number.isSafeInteger(props.now.getTime())) {
      return Object.freeze({ kind: "invalid_input" as const, reason: "invalid_time" as const })
    }

    const email = restoreIdentitySubject(props.email, "email")

    if (email instanceof Error) {
      return Object.freeze({ kind: "invalid_input" as const, reason: "invalid_email" as const })
    }

    const method = props.method ?? "password"
    const password = "password" in props ? SystemPasswordValue.create(props.password) : null

    if (password !== null && !(password instanceof SystemPasswordValue)) {
      return Object.freeze({ kind: "invalid_input" as const, reason: password.reason })
    }

    const subject =
      props.method === "oidc" ? restoreIdentitySubject(props.oidcSubject, "issuer") : null

    if (subject instanceof Error) {
      return Object.freeze({ kind: "invalid_input" as const, reason: "invalid_subject" as const })
    }

    const accountId = zAccountId.safeParse(this.c.var.uuid())
    const identityId = zIdentityId.safeParse(this.c.var.uuid())
    const rootBindingId = roleBindingIdSchema.safeParse(this.c.var.uuid())

    if (!accountId.success || !identityId.success || !rootBindingId.success) {
      return new Error("failed to generate System bootstrap identifiers")
    }

    const passwordHash =
      password === null
        ? null
        : await this.deps.passwordHasher
            .hash(password.toString())
            .catch((caught: unknown) =>
              caught instanceof Error ? caught : new Error("failed to hash System password"),
            )

    if (passwordHash instanceof Error) {
      return passwordHash
    }

    const auditEvent = createAuditEvent<AccountId>(this.c.var.uuid(), {
      actorAccountId: null,
      action: SYSTEM_AUDIT_ACTIONS.systemBootstrapCompleted,
      targetType: "system_account",
      targetId: accountId.data,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: null,
      beforeJson: null,
      afterJson: null,
      metadataJson: null,
      occurredAt: props.now,
    })

    if (auditEvent instanceof Error) {
      return auditEvent
    }

    const result = await this.deps.rootBootstrapAdapter.bootstrap({
      accountId: accountId.data,
      identityId: identityId.data,
      identitySubject:
        subject ?? (method === "passkey" ? identitySubjectSchema.parse(accountId.data) : email),
      identityProvider: method,
      email: email,
      passwordHash,
      rootBindingId: rootBindingId.data,
      occurredAt: props.now,
      auditEvent,
    })

    return result
  }
}
