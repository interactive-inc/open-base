import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { IdentityIdValue } from "@open-base/core/system/identity/domain/values/identity-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemPasskeyEnrollmentAdapter } from "@open-base/core/system/identity/infrastructure/adapters/system-passkey-enrollment.adapter"
import { PasskeyEnrollmentEntity } from "@open-base/core/system/identity/domain/entities/passkey-enrollment.entity"

type PreparedSystemPasskeyEnrollment = Readonly<{
  token: string
  expiresAt: Date
  statements: ReadonlyArray<D1PreparedStatement>
}>

/** パスキー招待の発行を、AccountやIdentityの作成と同じ保存単位へ載せる文にして返す。 */
export class SystemPasskeyEnrollment {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async prepare(
    input: Readonly<{
      accountId: AccountIdValue["value"]
      identityId: IdentityIdValue["value"]
      reason: PasskeyEnrollmentEntity["reason"]
      issuedByAccountId: AccountIdValue["value"] | null
      now: Date
    }>,
  ): Promise<PreparedSystemPasskeyEnrollment | Error> {
    const auditEventId = this.c.var.uuid()

    const issue = await PasskeyEnrollmentEntity.issue({
      id: this.c.var.uuid(),
      accountId: input.accountId,
      identityId: input.identityId,
      reason: input.reason,
      issuedByAccountId: input.issuedByAccountId,
      now: input.now,
    })

    if (issue instanceof Error) {
      return issue
    }

    const audit = issue.enrollment.toAuditEvent(auditEventId)

    if (audit instanceof Error) {
      return audit
    }

    return Object.freeze({
      token: issue.token,
      expiresAt: issue.enrollment.expiresAt,
      statements: new SystemPasskeyEnrollmentAdapter(this.c).prepareIssue(issue.enrollment, audit),
    })
  }
}
