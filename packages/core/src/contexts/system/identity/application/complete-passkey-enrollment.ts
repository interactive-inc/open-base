import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemAuditEventValue } from "@open-base/core/system/audit/domain/values/system-audit-event.value"
import { SystemAuditActionValue } from "@open-base/core/system/audit/domain/values/system-audit-action.value"
import type { SystemPasskeyEnrollmentAdapter } from "@open-base/core/system/identity/infrastructure/adapters/system-passkey-enrollment.adapter"
import { SystemSecretValue } from "@open-base/core/system/identity/domain/values/system-secret.value"

type Deps = Readonly<{
  enrollments: SystemPasskeyEnrollmentAdapter
}>

type Props = Readonly<{ token: string; now: Date }>

/**
 * パスキーの登録を検証した後に招待を消費する。消費とIdentityの有効化と監査は同じbatchで行う。
 * 使えない招待や同時に使われた招待は null を返す。
 */
export class CompletePasskeyEnrollment {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {}

  async execute(props: Props) {
    const token = new SystemSecretValue({ value: props.token })

    if (!token.isWellFormed) {
      return null
    }

    const tokenHash = await token.hash()

    if (tokenHash instanceof Error) {
      return tokenHash
    }

    const target = await this.deps.enrollments.findUsable(tokenHash, props.now)

    if (target === null || target instanceof Error) {
      return target
    }

    const event = SystemAuditEventValue.create(this.c.var.uuid(), {
      actorAccountId: target.accountId,
      action: new SystemAuditActionValue({ name: "authPasskeyEnrollmentCompleted" }).value,
      targetType: "system:account",
      targetId: target.accountId,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: null,
      beforeJson: null,
      afterJson: null,
      metadataJson: null,
      occurredAt: props.now,
    })

    if (event instanceof Error) {
      return event
    }

    const consumed = await this.deps.enrollments.consume(tokenHash, props.now, event)

    if (consumed === null || consumed instanceof Error) {
      return consumed
    }

    return target
  }
}
