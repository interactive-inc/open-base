import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { drivingDetectorRevisions as records } from "@open-base/core/database/schema/safety/driving"
import type { AlcoholDetectorEntity } from "@open-base/core/safety/driving/domain/entities/alcohol-detector.entity"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: records, target: "driving_detector" }

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const text = (max: number) => z.string().trim().min(1).max(max)

/** 保存した一つの版。 */
const recordSchema = z.strictObject({
  id,
  expected_revision: revision,
  label: text(100),
  home_base: text(200),
  status: z.enum(["in_use", "retired"]),
  reason: text(1000).nullable(),
})

type AlcoholDetectorRecord = z.infer<typeof recordSchema>

const parse = (row: { snapshot_json: string }) => recordSchema.parse(JSON.parse(row.snapshot_json))

/** アルコール検知器の版。読んだ識別子と版をSystemの監査に残す。 */
export class AlcoholDetectorRepository {
  constructor(private readonly c: Context) {}

  /** 最新の版か、一つの記録のすべての版を一覧する。`home_base` で絞れる。本文では検索しない。 */
  list(
    query: Readonly<{
      id?: string
      homeBase?: string
      history: boolean
      offset: number
      limit: number
    }>,
  ) {
    const filter = query.homeBase
    const page = omitKeys(query, ["homeBase"])

    return this.c.var.revisions.read<AlcoholDetectorRecord>(
      {
        ...storage,
        predicate: () => sql`0`,
        scope:
          filter === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json, '$.home_base') = ${filter}`,
      },
      page,
    )
  }

  async load(id: string, key: string) {
    const replay = (await this.c.var.revisions.load(records, { id, key, compare: "latest" })).replay

    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      state: await this.readState(id),
    }
  }

  /** 最新の版。記録が無ければ null。 */
  async readState(id: string) {
    const rows = (
      await this.c.env.DB.batch<{ revision: number; snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT revision, snapshot_json FROM ${records}
          WHERE record_id = ${id} ORDER BY revision DESC LIMIT 1`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const row = rows?.results[0]

    return row ? { detector: parse(row), revision: row.revision } : null
  }

  save(record: AlcoholDetectorEntity, key: string) {
    const command = {
      id: record.id,
      expected_revision: record.baseRevision,
      label: record.label,
      home_base: record.homeBase,
      status: record.status,
      reason: record.reason,
    }

    return this.c.var.revisions.save(storage, { command, key })
  }
}
