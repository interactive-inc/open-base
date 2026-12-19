import { createAuditEvent } from "@open-base/core/system/audit/domain/policies/create-audit-event.policy"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/domain/catalogs/audit/system-audit-action.catalog"
import type { InvalidSystemPasswordReason } from "@open-base/core/system/identity/domain/errors"
import {
  zAccountId,
  type AccountId,
} from "@open-base/core/system/identity/domain/schemas/iam/account-id.schema"
import { EmailValue } from "@open-base/core/system/identity/domain/values/identity/email.value"
import { SystemPasswordValue } from "@open-base/core/system/identity/domain/values/auth/system-password.value"
import { zIdentityId } from "@open-base/core/system/identity/domain/schemas/identity/identity-id.schema"
import { identitySubjectSchema } from "@open-base/core/system/identity/domain/schemas/identity/identity-subject.schema"
import { roleBindingIdSchema } from "@open-base/core/system/authorization/domain/schemas/iam/role-binding.schema"
import type {
  D1SystemRootBootstrapAdapter,
  SystemRootBootstrapAdapterResult,
} from "@open-base/core/system/authorization/infrastructure/adapters/iam/d1-system-root-bootstrap.adapter"
import { z } from "zod"

export type SystemPasswordHasher = Readonly<{
  hash: (password: string) => Promise<string | Error>
}>

type Props = Readonly<{
  passwordHasher: SystemPasswordHasher
  repository: Pick<D1SystemRootBootstrapAdapter, "bootstrap">
}>

export type BootstrapSystemRootCommand = Readonly<{ email: string; now: Date }> &
  (
    | Readonly<{ method?: "password"; password: string }>
    | Readonly<{ method: "passkey" }>
    | Readonly<{ method: "oidc"; oidcSubject: string }>
  )

export type BootstrapSystemRootResult =
  | SystemRootBootstrapAdapterResult
  | Readonly<{
      kind: "invalid_input"
      reason: "invalid_email" | "invalid_time" | "invalid_subject" | InvalidSystemPasswordReason
    }>
type BootstrapSystemRootContext = Props
type Context = BootstrapSystemRootContext

/** AccountEntity・Identity・credential・root binding・監査をCompanyなしで初期化する。 */
export class BootstrapSystemRoot {
  private static readonly emailSchema = EmailValue.schema
    .pipe(z.string().max(254))
    .pipe(identitySubjectSchema)

  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(command: BootstrapSystemRootCommand): Promise<BootstrapSystemRootResult | Error> {
    if (!Number.isSafeInteger(command.now.getTime())) {
      return Object.freeze({ kind: "invalid_input" as const, reason: "invalid_time" as const })
    }

    const email = BootstrapSystemRoot.emailSchema.safeParse(command.email)
    if (!email.success) {
      return Object.freeze({ kind: "invalid_input" as const, reason: "invalid_email" as const })
    }

    const method = command.method ?? "password"
    const password = "password" in command ? SystemPasswordValue.create(command.password) : null
    if (password !== null && !(password instanceof SystemPasswordValue)) {
      return Object.freeze({ kind: "invalid_input" as const, reason: password.reason })
    }
    const subject =
      command.method === "oidc" ? identitySubjectSchema.safeParse(command.oidcSubject) : null
    if (subject !== null && !subject.success) {
      return Object.freeze({ kind: "invalid_input" as const, reason: "invalid_subject" as const })
    }

    const accountId = zAccountId.safeParse(crypto.randomUUID())
    const identityId = zIdentityId.safeParse(crypto.randomUUID())
    const rootBindingId = roleBindingIdSchema.safeParse(crypto.randomUUID())
    if (!accountId.success || !identityId.success || !rootBindingId.success) {
      return new Error("failed to generate System bootstrap identifiers")
    }

    const passwordHash =
      password === null
        ? null
        : await this.c.passwordHasher
            .hash(password.toString())
            .catch((caught: unknown) =>
              caught instanceof Error ? caught : new Error("failed to hash System password"),
            )
    if (passwordHash instanceof Error) return passwordHash
    const auditEvent = createAuditEvent<AccountId>({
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
      occurredAt: command.now,
    })
    if (auditEvent instanceof Error) return auditEvent

    const result = await this.c.repository.bootstrap({
      accountId: accountId.data,
      identityId: identityId.data,
      identitySubject:
        subject?.data ??
        (method === "passkey" ? identitySubjectSchema.parse(accountId.data) : email.data),
      identityProvider: method,
      email: email.data,
      passwordHash,
      rootBindingId: rootBindingId.data,
      occurredAt: command.now,
      auditEvent,
    })
    return result
  }
}
