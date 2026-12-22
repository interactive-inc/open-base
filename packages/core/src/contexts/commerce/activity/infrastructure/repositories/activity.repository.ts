import { activityFields } from "@open-base/core/commerce/activity/lib/activity-fields"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { activityCatalogRevisions } from "@open-base/core/database/schema/commerce/activity/activities"
import { z } from "zod"
import { ActivityEntity } from "@open-base/core/commerce/activity/domain/entities/activity.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

type Revision = Readonly<{
  id: string
  expected_revision: number
  opportunity_id: string
  name: string
  channel: "other" | "call" | "meeting" | "visit" | "email"
  occurred_at: string
  notes: string
  status: "void" | "recorded"
  reason?: string | undefined
}>

const revisionSchema = z.strictObject(activityFields)

const storage = { table: activityCatalogRevisions, target: null }
export class ActivityRepository {
  constructor(private readonly c: Context) {}
  list(query: CatalogQuery) {
    return this.c.var.revisions.read<Revision>(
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
    const command: Revision = {
      id: entity.id,
      expected_revision: entity.expectedRevision,
      opportunity_id: entity.opportunityId,
      name: entity.name,
      channel: entity.channel,
      occurred_at: entity.occurredAt,
      notes: entity.notes,
      status: entity.status,
      ...(entity.reason === undefined ? {} : { reason: entity.reason }),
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
    const row = revisionSchema.parse(JSON.parse(json))

    return ActivityEntity.restore({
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
  }
}
