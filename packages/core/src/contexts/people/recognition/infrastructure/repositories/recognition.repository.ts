import {
  recognitionSnapshotSchema,
  type RecognitionSnapshot,
  type RecognitionEntity,
} from "@/contexts/people/recognition/domain/entities/recognition.entity"
import { saveCatalogRevision } from "@/lib/d1/save-catalog-revision"
import { readCatalogRevisions } from "@/lib/d1/read-catalog-revisions"
import type { CatalogStorageContext, CatalogQuery } from "@/lib/d1/catalog-storage"

const storage = { table: "recognition_catalog_revisions", target: "recognition" }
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
        predicate: "instr(lower(json_extract(snapshot_json,'$.message')),lower(?2))>0",
        scope: {
          predicate:
            "(json_extract(snapshot_json,'$.sender_id')=?6 OR json_extract(snapshot_json,'$.recipient_id')=?6)",
          values: [this.employeeId],
        },
      },
      query,
    )
  }
  async load(id: string, key: string) {
    const { db, guards, accountId } = this.context
    const [replay, first] = await db.batch<{ snapshot_json: string; revision: number }>([
      db
        .prepare(
          "SELECT revision,snapshot_json FROM recognition_catalog_revisions WHERE actor_account_id=? AND idempotency_key=? AND json_extract(snapshot_json,'$.sender_id')=?",
        )
        .bind(accountId, key, this.employeeId),
      db
        .prepare(
          "SELECT revision,snapshot_json FROM recognition_catalog_revisions WHERE record_id=? AND revision=1 AND json_extract(snapshot_json,'$.sender_id')=?",
        )
        .bind(id, this.employeeId),
      ...guards,
    ])
    const saved = replay?.results[0],
      original = first?.results[0]
    const parse = (row: { snapshot_json: string }) =>
      recognitionSnapshotSchema.parse(JSON.parse(row.snapshot_json))
    return {
      replay: saved ? { snapshot: parse(saved), revision: saved.revision } : null,
      original: original ? parse(original) : null,
    }
  }
  save(entity: RecognitionEntity, key: string) {
    if (entity.snapshot.sender_id !== this.employeeId) throw new Error("invalid_sender")
    return saveCatalogRevision(this.context, storage, { command: entity.snapshot, key })
  }
}
