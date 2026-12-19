import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { sql } from "drizzle-orm"
import { recognitionCatalogRevisions } from "@open-base/core/database/schema/talent/recognition/recognition"
import {
  recognitionSnapshotSchema,
  type RecognitionSnapshot,
  type RecognitionEntity,
} from "@open-base/core/talent/recognition/domain/entities/recognition.entity"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import type { CatalogStorageContext, CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: recognitionCatalogRevisions, target: "recognition" }
export class RecognitionRepository {
  constructor(
    private readonly context: CatalogStorageContext,
    private readonly employeeId: string,
  ) {}
  list(query: CatalogQuery) {
    return readCatalogRevisions<RecognitionSnapshot>(
      this.context,
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(json_extract(snapshot_json,'$.message')),lower(${search}))>0`,
        scope: sql`(json_extract(snapshot_json,'$.sender_id')=${this.employeeId} OR json_extract(snapshot_json,'$.recipient_id')=${this.employeeId})`,
      },
      query,
    )
  }
  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(
      this.context,
      recognitionCatalogRevisions,
      {
        id: id,
        key,
        compare: "first",
        owner: sql`json_extract(${recognitionCatalogRevisions.snapshotJson},'$.sender_id')=${this.employeeId}`,
      },
    )
    const parse = (row: { snapshot_json: string }) =>
      recognitionSnapshotSchema.parse(JSON.parse(row.snapshot_json))
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      original: current ? parse(current) : null,
    }
  }
  save(entity: RecognitionEntity, key: string) {
    if (entity.snapshot.sender_id !== this.employeeId) throw new Error("invalid_sender")
    return saveCatalogRevision(this.context, storage, { command: entity.snapshot, key })
  }
}
