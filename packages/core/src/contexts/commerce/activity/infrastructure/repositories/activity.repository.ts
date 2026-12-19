import {
  activityCommandSchema,
  type ActivityCommand,
} from "@/contexts/commerce/activity/domain/activity-command"
import type { ActivityEntity } from "@/contexts/commerce/activity/domain/entities/activity.entity"
import { saveCatalogRevision } from "@/lib/d1/save-catalog-revision"
import { readCatalogRevisions } from "@/lib/d1/read-catalog-revisions"
import type { CatalogStorageContext, CatalogQuery } from "@/lib/d1/catalog-storage"

const storage = { table: "activity_catalog_revisions", target: "activity" }
export class ActivityRepository {
  constructor(private readonly c: CatalogStorageContext) {}
  list(query: CatalogQuery) {
    return readCatalogRevisions<ActivityCommand>(
      this.c,
      { ...storage, predicate: "json_extract(snapshot_json,'$.opportunity_id')=?2" },
      query,
    )
  }
  async load(id: string, revision: number) {
    if (revision === 0) return null
    const statement = this.c.db
      .prepare(
        "SELECT snapshot_json FROM activity_catalog_revisions WHERE record_id=? AND revision=?",
      )
      .bind(id, revision)
    const [result] = await this.c.db.batch<{ snapshot_json: string }>([statement, ...this.c.guards])
    const row = result?.results[0]
    return row ? activityCommandSchema.parse(JSON.parse(row.snapshot_json)) : null
  }
  save(entity: ActivityEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: entity.command, key, references })
  }
}
