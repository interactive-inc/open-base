import { z } from "zod"
import { IncidentRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { incidentEntries as entries } from "@open-base/core/database/schema/compliance/incident"
import { IncidentEntryChange } from "@open-base/core/compliance/incident/domain/values/incident-entry-change.value"
import { IncidentEntryEntity } from "@open-base/core/compliance/incident/domain/entities/incident-entry.entity"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: entries, target: "incident_entry" }

/** 保存する経過の一件。 */
const incidentEntryRecordSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.literal(0),
  incident_id: z.string(),
  kind: z.enum(["investigation", "containment", "recovery", "prevention"]),
  occurred_at: z.string(),
  body: z.string(),
  evidence: z.array(
    z.strictObject({ type: z.enum(["audit_event", "observability"]), id: z.string() }),
  ),
  corrects_id: z.string().nullable(),
})

type IncidentEntryRecord = z.infer<typeof incidentEntryRecordSchema>

export class IncidentEntryRepository {
  constructor(private readonly c: Context) {}

  /**
   * 事故の経過を一覧する。訂正された記録も残して返し、訂正は `corrects_id` で元の記録を指す。本文で検索しない。
   * 読んだ記録の識別子だけを監査に残す。
   */
  list(incidentId: string, query: Readonly<{ offset: number; limit: number }>) {
    return this.c.var.revisions.read<IncidentEntryRecord>(
      {
        ...storage,
        predicate: () => sql`0`,
        scope: sql`json_extract(current.snapshot_json, '$.incident_id') = ${incidentId}`,
      },
      { ...query, history: false },
    )
  }

  /** 同じ冪等キーで記録した経過。経過は版を足さないので、同じ識別子の記録は `existing` に返す。 */
  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(entries, {
      id,
      key,
      compare: "first",
    })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      existing: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /** 訂正する記録と、その記録をすでに訂正した記録があるかを一度に読む。 */
  async readCorrected(id: string) {
    const batch2 = await this.c.env.DB.batch<{ snapshot_json: string }>([
      toD1Statement(
        this.c.env.DB,
        sql`SELECT snapshot_json FROM ${entries} WHERE record_id = ${id} LIMIT 1`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT snapshot_json FROM ${entries}
          WHERE json_extract(snapshot_json, '$.corrects_id') = ${id} LIMIT 1`,
      ),
      ...this.c.var.revisions.access.guards,
    ])

    const target = batch2[0]
    const corrections = batch2[1]
    const row = target?.results[0]

    return {
      corrected: row ? this.restore(row) : undefined,
      alreadyCorrected: (corrections?.results.length ?? 0) > 0,
    }
  }

  /** `incidentRevision` は記録の前に読んだ事故の版。その版が最新のままであることを、保存と同じバッチで確かめる。 */
  save(entry: IncidentEntryEntity, key: string, incidentRevision: number) {
    const command = {
      id: entry.id,
      expected_revision: 0 as const,
      incident_id: entry.incidentId,
      kind: entry.kind,
      occurred_at: entry.occurredAt,
      body: entry.body,
      evidence: entry.evidence,
      corrects_id: entry.correctsId,
    }

    return this.c.var.revisions.save(storage, {
      command,
      key,
      references: [
        new IncidentRepository(this.c).requireRevision(entry.incidentId, incidentRevision),
      ],
    })
  }

  private restore(stored: Readonly<{ snapshot_json: string }>) {
    const row = incidentEntryRecordSchema.parse(JSON.parse(stored.snapshot_json))

    return IncidentEntryEntity.from(new IncidentEntryChange(row))
  }
}
