import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { accidentRevisions as accidents } from "@open-base/core/database/schema/safety/accident"
import type { AccidentEntity } from "@open-base/core/safety/accident/domain/entities/accident.entity"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: accidents, target: "accident" }

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const date = z.iso.date()

const sha256 = z.string().regex(/^[0-9a-f]{64}$/u, "sha256")

const text = (max: number) => z.string().trim().min(1).max(max)

const document = z.strictObject({
  attachment_id: id,
  sha256,
})

/** 保存した一つの版。 */
const recordSchema = z
  .strictObject({
    id,
    expected_revision: revision,
    employee_id: id,
    occurred_at: z.iso.datetime({ offset: true }),
    place: text(500),
    circumstances: text(5000),
    outcome: z.enum(["death", "absence", "no_absence"]),
    absence_days: z.number().int().min(1).max(36500).nullable(),
    document: document.nullable(),
    recorded_on: date,
    status: z.enum(["recorded", "voided"]),
    reason: text(1000).nullable(),
  })
  .refine((value) => value.outcome === "absence" || value.absence_days === null, {
    message: "absence days only for absence",
    path: ["absence_days"],
  })

type AccidentRecord = z.infer<typeof recordSchema>

const parse = (row: { snapshot_json: string }) => recordSchema.parse(JSON.parse(row.snapshot_json))

/** 労働災害の記録の版。読んだ識別子と版をSystemの監査に残す。 */
export class AccidentRepository {
  constructor(private readonly c: Context) {}

  /** 最新の版か、一つの記録のすべての版を一覧する。従業員で絞れる。状況の文では検索しない。 */
  list(
    query: Readonly<{
      id?: string
      employeeId?: string
      history: boolean
      offset: number
      limit: number
    }>,
  ) {
    const employeeId = query.employeeId
    const page = omitKeys(query, ["employeeId"])

    return this.c.var.revisions.read<AccidentRecord>(
      {
        ...storage,
        predicate: () => sql`0`,
        scope:
          employeeId === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json, '$.employee_id') = ${employeeId}`,
      },
      page,
    )
  }

  async load(id: string, key: string) {
    const replay = (await this.c.var.revisions.load(accidents, { id, key, compare: "latest" }))
      .replay

    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      state: await this.readState(id),
    }
  }

  async readState(id: string) {
    const state = (await this.readStates([id]))[0]

    return state ?? null
  }

  /** 指した記録の最新の版。無い記録は返さない。 */
  async readStates(ids: readonly string[]) {
    const rows = (
      await this.c.env.DB.batch<{ revision: number; snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT current.revision AS revision, current.snapshot_json AS snapshot_json
          FROM ${accidents} current
          WHERE current.record_id IN (SELECT value FROM json_each(${JSON.stringify(ids)}))
            AND current.revision = (SELECT max(latest.revision) FROM ${accidents} latest
              WHERE latest.record_id = current.record_id)`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return (rows?.results ?? []).map((row) => ({ accident: parse(row), revision: row.revision }))
  }

  save(accident: AccidentEntity, key: string) {
    const command = {
      id: accident.id,
      expected_revision: accident.baseRevision,
      employee_id: accident.employeeId,
      occurred_at: accident.occurredAt,
      place: accident.place,
      circumstances: accident.circumstances,
      outcome: accident.outcome,
      absence_days: accident.absenceDays,
      document: accident.document,
      recorded_on: accident.recordedOn,
      status: accident.status,
      reason: accident.reason,
    }

    return this.c.var.revisions.save(storage, { command, key })
  }
}
