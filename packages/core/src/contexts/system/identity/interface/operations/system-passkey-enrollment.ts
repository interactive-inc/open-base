import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemPasskeyEnrollmentAdapter } from "@open-base/core/system/identity/infrastructure/adapters/system-passkey-enrollment.adapter"
import {
  createPasskeyEnrollmentIssue,
  type PasskeyEnrollmentReason,
} from "@open-base/core/system/identity/lib/create-passkey-enrollment-issue"
import type { AccountId } from "@open-base/core/system/identity/lib/account-id"
import type { IdentityId } from "@open-base/core/system/identity/lib/identity-id"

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
      accountId: AccountId
      identityId: IdentityId
      reason: PasskeyEnrollmentReason
      issuedByAccountId: AccountId | null
      now: Date
    }>,
  ): Promise<PreparedSystemPasskeyEnrollment | Error> {
    const enrollment = await createPasskeyEnrollmentIssue({
      auditEventId: this.c.var.uuid(),
      id: this.c.var.uuid(),
      accountId: input.accountId,
      identityId: input.identityId,
      reason: input.reason,
      issuedByAccountId: input.issuedByAccountId,
      now: input.now,
    })

    if (enrollment instanceof Error) {
      return enrollment
    }

    return Object.freeze({
      token: enrollment.token,
      expiresAt: enrollment.expiresAt,
      statements: new SystemPasskeyEnrollmentAdapter(this.c).prepareIssue(enrollment.issue),
    })
  }
}
