import { HiddenProjectIdsSql } from "@open-base/core/work/project/interface/queries/hidden-project-ids-sql"
import { JournalDrafts } from "@open-base/core/accounting/journal/interface/operations/journal-drafts"
import type { RevenueJournal } from "@open-base/core/accounting/revenue/domain/services/revenue-journal.service"
import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, sql, type SQL } from "drizzle-orm"
import { revenueScheduleRevisions as schedules } from "@open-base/core/database/schema/accounting/revenue"
import { RevenueScheduleChangeValue } from "@open-base/core/accounting/revenue/domain/values/revenue-schedule-change.value"
import { RevenueScheduleEntity } from "@open-base/core/accounting/revenue/domain/entities/revenue-schedule.entity"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"
import { isLatestCatalogRevision } from "@open-base/core/lib/d1/is-latest-catalog-revision"
import { omitKeys } from "@open-base/core/lib/utils"

const basisSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("order"), id: z.string(), line_number: z.number() }),
  z.strictObject({ type: z.enum(["project", "contract"]), id: z.string() }),
])

/** 保存した一つの版。`expected_revision` は一つ前の版の番号を表す。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  name: z.string(),
  basis: basisSchema.nullable(),
  counterparty: z.strictObject({ id: z.string(), revision: z.number(), name: z.string() }),
  currency: z.string(),
  price_basis: z.enum(["exclusive", "inclusive"]),
  total_minor: z.number(),
  lines: z.array(
    z.strictObject({
      month: z.string(),
      amount_minor: z.number(),
      status: z.enum(["planned", "recorded"]),
      recorded_on: z.string().nullable(),
    }),
  ),
  change: z.strictObject({ type: z.enum(["planned", "revised", "recorded", "reopened"]) }),
  reason: z.string(),
  journal_links: z
    .array(z.strictObject({ month: z.string(), revision: z.number(), entry_id: z.uuid() }))
    .optional(),
})

const storage = { table: schedules, target: "revenue_schedule" }

type Bases = ReadonlyArray<z.infer<typeof basisSchema>>

type RevenueScheduleQuery = CatalogQuery &
  Readonly<{
    counterparty_id?: string
    /** 元の受注、案件、契約の識別子。受注なら、どの明細の計上も返す。 */
    basis_id?: string
    /** 月の範囲と状態。渡したものに全て合う月が、一つでもある計上だけを返す。 */
    from?: string
    to?: string
    status?: "planned" | "recorded"
  }>

export class RevenueScheduleRepository {
  constructor(private readonly c: Context) {}

  /** 元の案件を見せられないときは、識別子や名前を含む予定も検索、再送、更新の対象から外す。 */
  private get hidden() {
    return new HiddenProjectIdsSql().execute({
      employeeId: this.c.var.revisions.access.employeeId ?? null,
    })
  }

  private visible(snapshot: SQL) {
    return sql`(json_extract(${snapshot}, '$.basis.type') IS NOT 'project' OR json_extract(${snapshot}, '$.basis.id') NOT IN (${this.hidden}))`
  }

  private projectGuards(schedule: RevenueScheduleEntity) {
    const basis = schedule.version.basis

    return basis?.type === "project"
      ? [batchGuard(this.c.env.DB, sql`${basis.id} NOT IN (${this.hidden})`)]
      : []
  }

  /**
   * 売上の計上の版を識別子の順に一覧する。検索語は計上の名前と相手の名前の一部に一致させる。計上済みの額と、まだ割り振って
   * いない額を計算して付ける。読んだ識別子と版だけを監査に残し、額、名前、検索語は残さない。
   */
  async list(query: RevenueScheduleQuery) {
    const line = and(
      query.from === undefined
        ? undefined
        : sql`json_extract(line.value, '$.month') >= ${query.from}`,
      query.to === undefined ? undefined : sql`json_extract(line.value, '$.month') <= ${query.to}`,
      query.status === undefined
        ? undefined
        : sql`json_extract(line.value, '$.status') = ${query.status}`,
    )

    const rows = await this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(${this.at("$.counterparty.name")}), lower(${search})) > 0`,
        scope: and(
          this.visible(sql`current.snapshot_json`),
          query.counterparty_id === undefined
            ? undefined
            : sql`${this.at("$.counterparty.id")} = ${query.counterparty_id}`,
          query.basis_id === undefined
            ? undefined
            : sql`current.record_id IN (SELECT record_id FROM ${schedules}
                WHERE revision = 1 AND json_extract(snapshot_json, '$.basis.id') = ${query.basis_id})`,
          line &&
            sql`EXISTS (SELECT 1 FROM json_each(current.snapshot_json, '$.lines') line WHERE ${line})`,
        ),
      },
      query,
    )

    return rows.map((row) => {
      const schedule = this.toEntity({
        ...omitKeys(row, [
          "record_id",
          "revision",
          "actor_account_id",
          "recorded_at",
          "request_id",
        ]),
        expected_revision: row.revision - 1,
      })

      return {
        ...omitKeys(row, ["journal_links"]),
        recorded_minor: schedule.recordedMinor,
        unscheduled_minor: schedule.unscheduledMinor,
      }
    })
  }

  /** 同じ冪等キーで記録した版と、最新の版を読む。 */
  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(schedules, {
      id,
      key,
      compare: "latest",
      owner: this.visible(sql`${schedules.snapshotJson}`),
    })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /** 同じ元の記録の計上がもう有るか。 */
  async isBasisTaken(schedule: RevenueScheduleEntity) {
    return (
      schedule.version.basis !== null &&
      (await checkCondition(
        this.c.env.DB,
        sql`EXISTS (${this.recordsOn([schedule.version.basis])})`,
      ))
    )
  }

  /** 元の記録のどれかに、売上を持つ計上があるか。 */
  async isRevenueHeld(bases: Bases) {
    return bases.length > 0 && (await checkCondition(this.c.env.DB, this.heldOn(bases)))
  }

  /**
   * 版を一つ足す。`sameSales` は、この版から持つ売上を指す、ほかの元の記録。そこに売上を持つ計上が無いことを、同じバッチで確かめる。
   * 元の記録が違うので、受注の明細と案件に同時に届くと、一意索引では断れない。
   */
  async save(
    schedule: RevenueScheduleEntity,
    key: string,
    sameSales: Bases,
    journal?: Exclude<ReturnType<RevenueJournal["changes"]>, ApplicationError>,
  ) {
    const statements: D1PreparedStatement[] = []
    const drafts = new JournalDrafts(this.c)
    const links = new Map(journal?.links)

    for (const change of journal?.changes ?? []) {
      if (change.kind === "cancel") {
        const result = await drafts.cancelLinked(change, this.c.var.uuid())

        if (result instanceof ApplicationError) {
          return result
        }

        statements.push(...(result?.statements ?? []))

        continue
      }

      if (change.old && (await drafts.awaitsReversal(change.old))) {
        return new ConflictError("revenue_journal_reversal_pending")
      }

      const id = this.c.var.uuid()
      const draft = await drafts.prepare({ ...change.draft, id }, this.c.var.uuid())

      if (draft instanceof ApplicationError) {
        return draft
      }

      statements.push(...draft.statements)
      links.set(change.month, { month: change.month, revision: schedule.revision, entry_id: id })
    }

    const row = this.toRow(schedule)

    if (links.size) {
      row.journal_links = [...links.values()]
    }

    return this.c.var.revisions.save(storage, {
      command: row,
      after: statements,
      key,
      references: [
        ...this.projectGuards(schedule),
        ...(sameSales.length === 0
          ? []
          : [batchGuard(this.c.env.DB, sql`NOT ${this.heldOn(sameSales)}`)]),
      ],
    })
  }

  /** 最新の版の総額が0でない計上が、元の記録のどれかにある。 */
  private heldOn(bases: Bases): SQL {
    return sql`EXISTS (SELECT 1 FROM ${schedules}
      WHERE ${schedules.recordId} IN (${this.recordsOn(bases)})
        AND ${isLatestCatalogRevision(storage, schedules)}
        AND json_extract(${schedules.snapshotJson}, '$.total_minor') > 0)`
  }

  /**
   * 元の記録のどれかを指す計上の識別子。元の記録は最初の版から変えないので、最初の版だけを見る。項目の並びは索引
   * `revenue_schedule_basis_once` と揃える。
   */
  private recordsOn(bases: Bases): SQL {
    return sql`SELECT first.record_id FROM json_each(${JSON.stringify(bases)}) sale
      JOIN ${schedules} first ON first.revision = 1
        AND json_extract(first.snapshot_json, '$.basis.id') = json_extract(sale.value, '$.id')
        AND json_extract(first.snapshot_json, '$.basis.type') = json_extract(sale.value, '$.type')
        AND coalesce(json_extract(first.snapshot_json, '$.basis.line_number'), 0)
          = coalesce(json_extract(sale.value, '$.line_number'), 0)`
  }

  /** 版の一つの項目。項目の場所は、束縛した値で渡すと索引が使われないので、文に直に書く。 */
  private at(path: string): SQL {
    return sql`json_extract(current.snapshot_json, ${sql.raw(`'${path}'`)})`
  }

  private toRow(schedule: RevenueScheduleEntity): z.infer<typeof rowSchema> {
    return {
      id: schedule.id,
      expected_revision: schedule.version.expected_revision,
      name: schedule.version.name,
      basis: schedule.version.basis,
      counterparty: schedule.version.counterparty,
      currency: schedule.version.currency,
      price_basis: schedule.version.price_basis,
      total_minor: schedule.version.total_minor,
      lines: schedule.version.lines,
      change: schedule.version.change,
      reason: schedule.version.reason,
    }
  }

  private restore(row: Readonly<{ snapshot_json: string }>) {
    return this.toEntity(rowSchema.parse(JSON.parse(row.snapshot_json)))
  }

  private toEntity(row: z.infer<typeof rowSchema>) {
    return new RevenueScheduleEntity({
      version: new RevenueScheduleChangeValue(omitKeys(row, ["journal_links"])),
      journalLinks: row.journal_links,
    })
  }
}
