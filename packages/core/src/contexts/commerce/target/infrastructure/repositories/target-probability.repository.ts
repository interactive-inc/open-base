import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql, type SQL } from "drizzle-orm"
import { targetProbabilityRevisions as probabilities } from "@open-base/core/database/schema/commerce/target"
import type { TargetProbabilityEntity } from "@open-base/core/commerce/target/domain/entities/target-probability.entity"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import { z } from "zod"

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

const id = z.uuid().lowercase()

const expectedRevision = z.number().int().min(0).max(2147483646)

/** 理由。省ける。書いたときは版に残す。 */
const reason = z.string().trim().min(1).max(1000).optional()

/** 段階ごとの確度。0から100の整数の百分率。 */
const rate = z.number().int().min(0).max(100)

/** 保存した確度の版。 */
const snapshotSchema = z
  .strictObject({
    id,
    expected_revision: expectedRevision,
    starts_on: date,
    ends_on: date,
    rates: z.strictObject({ lead: rate, qualified: rate, negotiating: rate }),
    action: z.enum(["define", "revise"]),
    reason,
  })
  .refine((value) => value.starts_on <= value.ends_on, "invalid period")

type TargetProbabilitySnapshot = z.infer<typeof snapshotSchema>

const storage = { table: probabilities, target: null }
const parse = (row: { snapshot_json: string }) =>
  snapshotSchema.parse(JSON.parse(row.snapshot_json))

type TargetProbabilityQuery = CatalogQuery & Readonly<{ active_on?: string }>

export class TargetProbabilityRepository {
  static revisionOf(entity: TargetProbabilityEntity) {
    return {
      id: entity.id,
      expected_revision: entity.expectedRevision,
      starts_on: entity.startsOn,
      ends_on: entity.endsOn,
      rates: entity.rates,
      action: entity.action,
      ...(entity.reason === undefined ? {} : { reason: entity.reason }),
    }
  }

  constructor(private readonly c: Context) {}

  /** 期間の確度を一覧する。`active_on` はその日を期間に含む確度に絞る。 */
  list(query: TargetProbabilityQuery) {
    const scope: SQL | undefined =
      query.active_on === undefined
        ? undefined
        : sql`json_extract(current.snapshot_json, '$.starts_on') <= ${query.active_on}
          AND json_extract(current.snapshot_json, '$.ends_on') >= ${query.active_on}`

    return this.c.var.revisions.read<TargetProbabilitySnapshot>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(json_extract(current.snapshot_json, '$.reason')), lower(${search})) > 0`,
        scope,
      },
      query,
    )
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(probabilities, {
      id,
      key,
      compare: "latest",
    })

    const replay = loaded.replay
    const current = loaded.current

    return {
      replay: replay ? { record: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  /** 期間がちょうど一致する確度の最新の版。 */
  async forPeriod(
    period: Readonly<{ starts_on: string; ends_on: string }>,
  ): Promise<Readonly<{ revision: number; record: TargetProbabilitySnapshot }> | null> {
    const result = (
      await this.c.env.DB.batch<{ revision: number; snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT current.revision, current.snapshot_json FROM ${probabilities} current
          WHERE current.record_id = (
            SELECT first.record_id FROM ${probabilities} first
            WHERE first.revision = 1
              AND json_extract(first.snapshot_json, '$.starts_on') = ${period.starts_on}
              AND json_extract(first.snapshot_json, '$.ends_on') = ${period.ends_on}
          )
          ORDER BY current.revision DESC LIMIT 1`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const row = result?.results[0]

    return row ? { revision: row.revision, record: parse(row) } : null
  }

  save(probability: TargetProbabilityEntity, key: string) {
    return this.c.var.revisions.save(storage, {
      command: TargetProbabilityRepository.revisionOf(probability),
      key,
    })
  }

  /** 確度を全ての版ごと消す。見込みの写しが指す確度は trigger が拒否する。 */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, command)
  }
}
