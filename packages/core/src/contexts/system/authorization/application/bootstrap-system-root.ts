import { IdentityIdValue } from "@open-base/core/system/identity/domain/values/identity-id.value"
import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { D1SystemRootBootstrapAdapter } from "@open-base/core/system/authorization/infrastructure/adapters/d1-system-root-bootstrap.adapter"
import { PasswordHashValue } from "@open-base/core/system/identity/domain/values/password-hash.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemAuditEventValue } from "@open-base/core/system/audit/domain/values/system-audit-event.value"
import { SystemAuditActionValue } from "@open-base/core/system/audit/domain/values/system-audit-action.value"
import { SystemPasswordValue } from "@open-base/core/system/identity/domain/values/system-password.value"
import { IdentitySubjectValue } from "@open-base/core/system/identity/domain/values/identity-subject.value"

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

    const email = IdentitySubjectValue.fromEmail(props.email)

    if (email instanceof Error) {
      return Object.freeze({ kind: "invalid_input" as const, reason: "invalid_email" as const })
    }

    const method = props.method ?? "password"
    const password = "password" in props ? SystemPasswordValue.create(props.password) : null

    if (password !== null && !(password instanceof SystemPasswordValue)) {
      return Object.freeze({ kind: "invalid_input" as const, reason: password.reason })
    }

    const subject = props.method === "oidc" ? IdentitySubjectValue.create(props.oidcSubject) : null

    if (subject instanceof Error) {
      return Object.freeze({ kind: "invalid_input" as const, reason: "invalid_subject" as const })
    }

    const accountId = new AccountIdValue({ value: this.c.var.uuid() }).value
    const identityId = new IdentityIdValue({ value: this.c.var.uuid() }).value

    // パスキーは登録するまで外部の識別子を持たないため、Accountの識別子を主体の識別子にする。
    const identitySubject =
      subject ?? (method === "passkey" ? IdentitySubjectValue.create(accountId) : email)

    if (identitySubject instanceof Error) {
      return identitySubject
    }

    const passwordHash =
      password === null || !("passwordPepper" in props)
        ? null
        : await PasswordHashValue.derive(password.toString(), props.passwordPepper).catch(
            (cause: unknown) =>
              cause instanceof Error
                ? cause
                : new Error("failed to hash System password", { cause }),
          )

    if (passwordHash instanceof Error) {
      return passwordHash
    }

    const auditEvent = SystemAuditEventValue.create<AccountIdValue["value"]>(this.c.var.uuid(), {
      actorAccountId: null,
      action: new SystemAuditActionValue({ name: "systemBootstrapCompleted" }).value,
      targetType: "system_account",
      targetId: accountId,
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
      accountId,
      identityId,
      identitySubject: identitySubject.value,
      identityProvider: method,
      email: email.value,
      passwordHash: passwordHash?.value ?? null,
      rootBindingId: this.c.var.uuid(),
      occurredAt: props.now,
      auditEvent,
    })

    return result
  }
}
