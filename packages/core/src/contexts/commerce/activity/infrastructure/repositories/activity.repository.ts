import { readCatalogSnapshot } from "@open-base/core/lib/d1/read-catalog-snapshot"
import { sql } from "drizzle-orm"
import { activityCatalogRevisions } from "@open-base/core/database/schema/commerce/activity/activities"
import {
  activityCommandSchema,
  type ActivityCommand,
} from "@open-base/core/commerce/activity/domain/activity-command"
import type { ActivityEntity } from "@open-base/core/commerce/activity/domain/entities/activity.entity"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import type { CatalogStorageContext, CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: activityCatalogRevisions, target: "activity" }
export class ActivityRepository {
  constructor(private readonly c: CatalogStorageContext) {}
  list(query: CatalogQuery) {
    return readCatalogRevisions<ActivityCommand>(
      this.c,
      {
        ...storage,
        predicate: (search) => sql`json_extract(snapshot_json,'$.opportunity_id')=${search}`,
      },
      query,
    )
  }
  load(id: string, revision: number) {
    return readCatalogSnapshot(this.c, activityCatalogRevisions, { id, revision }, (value) =>
      activityCommandSchema.parse(value),
    )
  }
  save(entity: ActivityEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: entity.command, key, references })
  }
}
