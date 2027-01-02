import { FeedbackNotificationAdapter } from "@open-base/core/feedback/feedback/infrastructure/adapters/feedback-notification.adapter"
import { z } from "zod"
import { sql } from "drizzle-orm"
import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  feedbackRevisions as reports,
  feedbackReplies as replies,
} from "@open-base/core/database/schema/feedback/feedback"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { FeedbackReplyEntity } from "@open-base/core/feedback/feedback/domain/entities/feedback-reply.entity"

const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.literal(0),
  feedback_id: z.string(),
  body: z.string(),
})

const storage = { table: replies, target: "feedback_reply" }

type FeedbackReplyQuery = Omit<CatalogQuery, "search" | "history" | "id">

export class FeedbackReplyRepository {
  constructor(private readonly c: Context) {}

  /** 報告への返信を、書いた順に返す。読んだ返信の識別子だけを監査に残す。 */
  list(feedbackId: string, query: FeedbackReplyQuery, reporter: string) {
    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        order: sql`current.recorded_at`,
        predicate: () => sql`0`,
        scope: sql`json_extract(current.snapshot_json, '$.feedback_id') = ${feedbackId}
         AND EXISTS(SELECT 1 FROM ${reports} s WHERE s.record_id=${feedbackId} AND s.revision=1 AND json_extract(s.snapshot_json,'$.reporter_account_id')=${reporter})`,
      },
      { ...query, history: false },
    )
  }

  /** 同じ冪等キーで記録した返信と、同じ識別子の返信を読む。 */
  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(replies, { id, key, compare: "first" })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      existing: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /** 返信を一件足す。同時に消された報告には足さないように、報告があることを同じバッチで確かめる。 */
  async save(reply: FeedbackReplyEntity, key: string) {
    if (!reply.reporterAccountId) {
      throw new Error("feedback_reporter_required")
    }

    const notification = await new FeedbackNotificationAdapter(this.c).prepare({
      reporter: reply.reporterAccountId,
      feedbackId: reply.feedbackId,
      change: "replied",
      version: reply.id,
    })

    if (notification instanceof Error) {
      return notification
    }

    return this.c.var.revisions.save(storage, {
      command: this.toRow(reply),
      after: notification,
      key,
      references: [
        batchGuard(
          this.c.env.DB,
          sql`EXISTS (SELECT 1 FROM ${reports} WHERE record_id = ${reply.feedbackId} AND revision=1 AND json_extract(snapshot_json,'$.reporter_account_id')=${reply.reporterAccountId})`,
        ),
      ],
    })
  }

  private toRow(reply: FeedbackReplyEntity): z.infer<typeof rowSchema> {
    return {
      id: reply.id,
      expected_revision: 0,
      feedback_id: reply.feedbackId,
      body: reply.body,
    }
  }

  private restore(stored: Readonly<{ snapshot_json: string }>) {
    const row = rowSchema.parse(JSON.parse(stored.snapshot_json))

    return new FeedbackReplyEntity({ id: row.id, feedbackId: row.feedback_id, body: row.body })
  }
}
