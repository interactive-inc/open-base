import { z } from "zod"
import { sql } from "drizzle-orm"
import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  feedbackLabelHeads as heads,
  feedbackLabelRevisions as labels,
} from "@open-base/core/database/schema/feedback/feedback"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import { FeedbackLabelEntity } from "@open-base/core/feedback/feedback/domain/entities/feedback-label.entity"
import { FeedbackLabelChangeValue } from "@open-base/core/feedback/feedback/domain/values/feedback-label-change.value"

const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  name: z.string(),
})

const storage = { table: labels, target: "feedback_label", head: heads }

export class FeedbackLabelRepository {
  constructor(private readonly c: Context) {}

  /** 今あるラベルを名前の順に返す。読んだラベルの識別子と版だけを監査に残す。 */
  list(query: CatalogQuery) {
    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: () => sql`0`,
        order: sql`json_extract(current.snapshot_json, '$.name')`,
      },
      query,
    )
  }

  /** 同じ冪等キーで記録した版と、最新の版を読む。 */
  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(labels, {
      id,
      key,
      compare: "latest",
      head: heads,
    })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /** 渡したラベルが全て今あるか。 */
  async areKnown(ids: ReadonlyArray<string>) {
    if (ids.length === 0) {
      return true
    }

    return this.holds(
      sql`(SELECT count(*) FROM ${heads}
        WHERE record_id IN (SELECT value FROM json_each(${JSON.stringify(ids)}))) = ${ids.length}`,
    )
  }

  /** ほかのラベルが、大文字と小文字の違いを無視して同じ名前か。 */
  isNameTaken(label: FeedbackLabelEntity) {
    return this.holds(this.taken(label))
  }

  /** ラベルの版を足す。同時に同じ名前のラベルが入っていないことを、同じバッチで確かめる。 */
  save(label: FeedbackLabelEntity, key: string) {
    return this.c.var.revisions.save(storage, {
      command: this.toRow(label),
      key,
      references: [batchGuard(this.c.env.DB, sql`NOT ${this.taken(label)}`)],
    })
  }

  /** ラベルを全ての版ごと消す。報告の版は書き換えず、読むときに無いラベルを除く。 */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
    })
  }

  private taken(label: FeedbackLabelEntity) {
    return sql`EXISTS (SELECT 1 FROM ${heads} AS head JOIN ${labels} AS saved
      ON saved.record_id = head.record_id AND saved.revision = head.revision
      WHERE head.record_id <> ${label.id}
        AND lower(json_extract(saved.snapshot_json, '$.name')) = lower(${label.version.name}))`
  }

  private async holds(condition: ReturnType<typeof sql>) {
    const batch = await this.c.env.DB.batch<{ held: number }>([
      toD1Statement(this.c.env.DB, sql`SELECT ${condition} AS held`),
      ...this.c.var.revisions.access.guards,
    ])

    return batch[0]?.results[0]?.held === 1
  }

  private toRow(label: FeedbackLabelEntity): z.infer<typeof rowSchema> {
    return {
      id: label.id,
      expected_revision: label.version.expected_revision,
      name: label.version.name,
    }
  }

  private restore(stored: Readonly<{ snapshot_json: string }>) {
    return new FeedbackLabelEntity({
      version: new FeedbackLabelChangeValue(rowSchema.parse(JSON.parse(stored.snapshot_json))),
    })
  }
}
