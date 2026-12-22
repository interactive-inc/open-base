import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type SystemAccountInvitationRevocationResult = "revoked" | "not_found" | "used" | "already_revoked"

type Props = Readonly<{ id: string; writtenAt: Date }>

/** 未使用の招待だけを取り消し、使用済み招待の履歴は保全する。 */
export class RevokeSystemAccountInvitation {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<SystemAccountInvitationRevocationResult | Error> {
    const database = this.c.env.DB

    const writtenAt = props.writtenAt.getTime()

    if (props.id.length < 1 || props.id.length > 255 || !Number.isSafeInteger(writtenAt)) {
      return new Error("Invalid System account invitation revocation")
    }

    try {
      const revoked = await toD1Statement(
        database,
        sql`UPDATE system_account_invitations
         SET revoked_at = ${writtenAt}, updated_at = ${writtenAt}
         WHERE id = ${props.id} AND accepted_by_account_id IS NULL AND revoked_at IS NULL
           AND created_at <= ${writtenAt}
         RETURNING id`,
      ).all<{ id: string }>()

      if (!revoked.success) {
        return new Error("System account invitation revocation failed")
      }

      if (revoked.results.length > 0) {
        return "revoked"
      }

      const invitation = await toD1Statement(
        database,
        sql`SELECT accepted_by_account_id FROM system_account_invitations WHERE id = ${props.id}`,
      ).first<{ accepted_by_account_id: string | null }>()

      if (invitation === null) {
        return "not_found"
      }

      return invitation.accepted_by_account_id === null ? "already_revoked" : "used"
    } catch (cause) {
      return cause instanceof Error
        ? cause
        : new Error("System account invitation revocation failed")
    }
  }
}
