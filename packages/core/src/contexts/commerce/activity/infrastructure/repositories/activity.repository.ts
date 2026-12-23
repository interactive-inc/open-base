import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { activityCatalogRevisions } from "@open-base/core/database/schema/commerce/activity"
import { z } from "zod"
import { ActivityEntity } from "@open-base/core/commerce/activity/domain/entities/activity.entity"
import { ActivityChangeValue } from "@open-base/core/commerce/activity/domain/values/activity-change.value"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

/** 保存した版のJSONの形。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  opportunity_id: z.string(),
  name: z.string(),
  channel: z.enum(["call", "meeting", "visit", "email", "other"]),
  occurred_at: z.string(),
  notes: z.string(),
  status: z.enum(["recorded", "void"]),
  reason: z.string().optional(),
})

const storage = { table: activityCatalogRevisions, target: null }

export class ActivityRepository {
  constructor(private readonly c: Context) {}
  list(query: CatalogQuery) {
    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) => sql`json_extract(snapshot_json,'$.opportunity_id')=${search}`,
      },
      query,
    )
  }
  /** 同じ冪等キーで記録した版と、最新の版を読む。 */
  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(activityCatalogRevisions, {
      id,
      key,
      compare: "latest",
    })

    return {
      replay: loaded.replay ? this.restore(loaded.replay.snapshot_json) : null,
      latest: loaded.current ? this.restore(loaded.current.snapshot_json) : null,
    }
  }

  save(entity: ActivityEntity, key: string) {
    const command: z.infer<typeof rowSchema> = {
      id: entity.id,
      expected_revision: entity.expectedRevision,
      opportunity_id: entity.opportunityId,
      name: entity.name,
      channel: entity.channel,
      occurred_at: entity.occurredAt,
      notes: entity.notes,
      status: entity.status,
      reason: entity.reason,
    }

    return this.c.var.revisions.save(storage, {
      command,
      key,
    })
  }

  /** 営業活動を全ての版ごと消す。 */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, command)
  }

  private restore(json: string) {
    const row = rowSchema.parse(JSON.parse(json))

    const change = new ActivityChangeValue({
      id: row.id,
      expectedRevision: row.expected_revision,
      opportunityId: row.opportunity_id,
      name: row.name,
      channel: row.channel,
      occurredAt: row.occurred_at,
      notes: row.notes,
      status: row.status,
      reason: row.reason,
    })

    return new ActivityEntity(change)
  }
}
