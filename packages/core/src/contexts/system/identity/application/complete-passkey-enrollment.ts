import type { Context } from "@open-base/core/lib/database/execution-context"
import type { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import { createAuditEvent } from "@open-base/core/system/audit/lib/audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/system-audit-action"
import type {
  SystemPasskeyEnrollmentAdapter,
  SystemPasskeyEnrollmentTarget,
} from "@open-base/core/system/identity/infrastructure/adapters/system-passkey-enrollment.adapter"
import { hashSystemPasskeyEnrollmentToken } from "@open-base/core/system/identity/lib/hash-system-passkey-enrollment-token"

type Deps = Readonly<{
  enrollments: SystemPasskeyEnrollmentAdapter
  auditWriter: SystemAuditWriter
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

  async execute(props: Props): Promise<SystemPasskeyEnrollmentTarget | null | Error> {
    const tokenHash = await hashSystemPasskeyEnrollmentToken(props.token)

    if (tokenHash === null || tokenHash instanceof Error) {
      return tokenHash
    }

    const target = await this.deps.enrollments.findUsable(tokenHash, props.now)

    if (target === null || target instanceof Error) {
      return target
    }

    const event = createAuditEvent(this.c.var.uuid(), {
      actorAccountId: target.accountId,
      action: SYSTEM_AUDIT_ACTIONS.authPasskeyEnrollmentCompleted,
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

    const consumed = await this.deps.enrollments.consume(
      tokenHash,
      props.now,
      this.deps.auditWriter.prepareAppend(event),
    )

    if (consumed === null || consumed instanceof Error) {
      return consumed
    }

    return target
  }
}
