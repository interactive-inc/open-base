import { sql } from "drizzle-orm"
import {
  whistleblowingReporterMessages as messages,
  whistleblowingRequestKeys as keys,
} from "@open-base/core/database/schema/compliance/whistleblowing/whistleblowing"
import type { WhistleblowingPublicContext } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-report.repository"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/** 通報者が足した情報の中身。本文と、関係を申し出た人事の発令の識別子だけ。 */
export type WhistleblowingReporterMessageContent = Readonly<{
  message: string | null
  personnel_action_ids: ReadonlyArray<string>
}>

/** 通報者が確認の番号で足した情報。追記だけで、受け付けた日だけを持つ。 */
export class WhistleblowingReporterMessageRepository {
  constructor(private readonly c: WhistleblowingPublicContext) {}

  /** 通報に次に足す情報の番号。 */
  async nextSequence(reportId: string) {
    const row = await toD1Statement(
      this.c.db,
      sql`SELECT coalesce(max(sequence), 0) + 1 AS next FROM ${messages} WHERE report_id = ${reportId}`,
    ).first<{ next: number }>()
    return row?.next ?? 1
  }

  /**
   * 情報を一件足す。番号は読んだ次の番号で、追記の前に別の情報が足されていればtriggerが取り消して `message_conflict`
   * を返す。同じバッチで冪等キーと監査の一行も足し、同じ冪等キーの同時の追加は一つだけが残り、もう一つは
   * `idempotency_conflict` を返す。
   */
  async append(input: {
    reportId: string
    sequence: number
    receivedOn: string
    content: WhistleblowingReporterMessageContent
    keySha256: string
    digest: string
    expiresOn: string
    purge: D1PreparedStatement
    effects: readonly D1PreparedStatement[]
  }) {
    try {
      await this.c.db.batch([
        input.purge,
        toD1Statement(
          this.c.db,
          sql`INSERT INTO ${messages} (report_id, sequence, received_on, content_json)
            VALUES (${input.reportId}, ${input.sequence}, ${input.receivedOn}, ${JSON.stringify({
              message: input.content.message,
              personnel_action_ids: input.content.personnel_action_ids,
            })})`,
        ),
        toD1Statement(
          this.c.db,
          sql`INSERT INTO ${keys} (key_sha256, report_id, target, sequence, digest, expires_on)
            VALUES (${input.keySha256}, ${input.reportId}, 'message', ${input.sequence},
            ${input.digest}, ${input.expiresOn})`,
        ),
        ...input.effects,
      ])
      return null
    } catch (error) {
      if (!(error instanceof Error)) throw error
      if (/UNIQUE constraint failed: whistleblowing_request_keys/i.test(error.message))
        return "idempotency_conflict" as const
      if (
        /catalog_revision_conflict|UNIQUE constraint failed: whistleblowing_reporter_messages/i.test(
          error.message,
        )
      )
        return "message_conflict" as const
      throw error
    }
  }
}
