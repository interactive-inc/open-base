import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { recognitionCatalogRevisions } from "@open-base/core/database/schema/talent/recognition/recognition"
import {
  recognitionSnapshotSchema,
  type RecognitionSnapshot,
  type RecognitionEntity,
} from "@open-base/core/talent/recognition/domain/entities/recognition.entity"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: recognitionCatalogRevisions, target: "recognition" }
export class RecognitionRepository {
  constructor(private readonly c: Context) {}
  list(query: CatalogQuery) {
    return this.c.var.revisions.read<RecognitionSnapshot>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(json_extract(snapshot_json,'$.message')),lower(${search}))>0`,
        scope: sql`(json_extract(snapshot_json,'$.sender_id')=${this.c.var.revisions.employeeId} OR json_extract(snapshot_json,'$.recipient_id')=${this.c.var.revisions.employeeId})`,
      },
      query,
    )
  }
  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(recognitionCatalogRevisions, {
      id: id,
      key,
      compare: "first",
      owner: sql`json_extract(${recognitionCatalogRevisions.snapshotJson},'$.sender_id')=${this.c.var.revisions.employeeId}`,
    })
    const replay = loaded.replay
    const current = loaded.current
    const parse = (row: { snapshot_json: string }) =>
      recognitionSnapshotSchema.parse(JSON.parse(row.snapshot_json))
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      original: current ? parse(current) : null,
    }
  }
  save(entity: RecognitionEntity, key: string) {
    if (entity.senderId !== this.c.var.revisions.employeeId) throw new Error("invalid_sender")
    const command = {
      id: entity.id,
      expected_revision: entity.baseRevision,
      recipient_id: entity.recipientId,
      points: entity.points,
      message: entity.message,
      status: entity.status,
      sender_id: entity.senderId,
      month: entity.month,
      reason: entity.reason,
    }
    return this.c.var.revisions.save(storage, { command, key })
  }
  /** 送った人の称賛を全ての版ごと消し、消したことを同じバッチで監査に残す。他の人の称賛は無いものとして扱う。 */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
      owner: sql`json_extract(${recognitionCatalogRevisions.snapshotJson},'$.sender_id')=${this.c.var.revisions.employeeId}`,
    })
  }
}
