import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { drivingDetectorRevisions as records } from "@open-base/core/database/schema/safety/driving"
import { AlcoholDetectorEntity } from "@open-base/core/safety/driving/domain/entities/alcohol-detector.entity"
import { AlcoholDetectorChangeValue } from "@open-base/core/safety/driving/domain/values/alcohol-detector-change.value"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: records, target: "driving_detector" }

/** 保存した版の形。値の範囲は読み戻すときに値の側で確かめる。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  label: z.string(),
  home_base: z.string(),
  status: z.enum(["in_use", "retired"]),
  reason: z.string().nullable(),
})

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

    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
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
      replay: replay ? this.restore(replay.snapshot_json) : null,
      state: await this.readState(id),
    }
  }

  /** 最新の版。記録が無ければ null。 */
  async readState(id: string) {
    const rows = (
      await this.c.env.DB.batch<{ snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT snapshot_json FROM ${records}
          WHERE record_id = ${id} ORDER BY revision DESC LIMIT 1`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const row = rows?.results[0]

    return row ? this.restore(row.snapshot_json) : null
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

  /** 保存した版を読み戻す。 */
  private restore(snapshotJson: string) {
    return AlcoholDetectorEntity.from(
      new AlcoholDetectorChangeValue(rowSchema.parse(JSON.parse(snapshotJson))),
    )
  }
}
