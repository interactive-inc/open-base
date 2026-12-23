import type { D1SystemRootBootstrapAdapter } from "@open-base/core/system/authorization/infrastructure/adapters/d1-system-root-bootstrap.adapter"
import { hashPassword } from "@open-base/core/system/identity/lib/hash-password"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { createAuditEvent } from "@open-base/core/system/audit/lib/audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/system-audit-action"
import { type AccountId, zAccountId } from "@open-base/core/system/identity/lib/account-id"
import { SystemPasswordValue } from "@open-base/core/system/identity/domain/values/system-password.value"
import { zIdentityId } from "@open-base/core/system/identity/lib/identity-id"
import {
  identitySubjectSchema,
  restoreIdentitySubject,
} from "@open-base/core/system/identity/lib/identity-subject"
import { roleBindingIdSchema } from "@open-base/core/system/authorization/lib/role-binding"

type Deps = Readonly<{
  rootBootstrapAdapter: D1SystemRootBootstrapAdapter
}>

type Props = Readonly<{ email: string; now: Date }> &
  (
    | Readonly<{ method?: "password"; password: string; passwordPepper: string }>
    | Readonly<{ method: "passkey" }>
    | Readonly<{ method: "oidc"; oidcSubject: string }>
  )

/** AccountEntity・Identity・credential・root binding・監査をCompanyなしで初期化する。 */
export class BootstrapSystemRoot {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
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
      password === null || !("passwordPepper" in props)
        ? null
        : await hashPassword(password.toString(), props.passwordPepper).catch((cause: unknown) =>
            cause instanceof Error ? cause : new Error("failed to hash System password", { cause }),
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
