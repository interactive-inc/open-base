import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

export type SystemAccountInvitationRevocationResult =
  | "revoked"
  | "not_found"
  | "used"
  | "already_revoked"

/** 未使用の招待だけを取り消し、使用済み招待の履歴は保全する。 */
export class RevokeSystemAccountInvitation {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(
    input: Readonly<{ id: string; writtenAt: Date }>,
  ): Promise<SystemAccountInvitationRevocationResult | Error> {
    const database = this.c.env.DB

    const writtenAt = input.writtenAt.getTime()
    if (input.id.length < 1 || input.id.length > 255 || !Number.isSafeInteger(writtenAt)) {
      return new Error("Invalid System account invitation revocation")
    }

    try {
      const revoked = await toD1Statement(
        database,
        sql`UPDATE system_account_invitations
         SET revoked_at = ${writtenAt}, updated_at = ${writtenAt}
         WHERE id = ${input.id} AND accepted_by_account_id IS NULL AND revoked_at IS NULL
           AND created_at <= ${writtenAt}
         RETURNING id`,
      ).all<{ id: string }>()
      if (!revoked.success) return new Error("System account invitation revocation failed")
      if (revoked.results.length > 0) return "revoked"

      const invitation = await toD1Statement(
        database,
        sql`SELECT accepted_by_account_id FROM system_account_invitations WHERE id = ${input.id}`,
      ).first<{ accepted_by_account_id: string | null }>()
      if (invitation === null) return "not_found"
      return invitation.accepted_by_account_id === null ? "already_revoked" : "used"
    } catch (cause) {
      return cause instanceof Error
        ? cause
        : new Error("System account invitation revocation failed")
    }
  }
}
