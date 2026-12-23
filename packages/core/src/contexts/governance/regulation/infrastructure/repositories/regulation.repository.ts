import { ApplicationError } from "@open-base/core/lib/errors"
import { RegulationAttachmentAdapter } from "@open-base/core/governance/regulation/infrastructure/adapters/regulation-attachment.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { and, desc, eq, sql, type SQL } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import {
  regulationEvents as events,
  regulationRevisions as regulations,
} from "@open-base/core/database/schema/governance/regulation"
import { RegulationEntity } from "@open-base/core/governance/regulation/domain/entities/regulation.entity"
import { z } from "zod"
import { RegulationChangeValue } from "@open-base/core/governance/regulation/domain/values/regulation-change.value"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: regulations, target: "regulation" }

/** 保存した版のJSONの形。内容の規則は `RegulationChangeValue` が確かめる。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  kind: z.enum(["work_rules", "rule", "overtime_agreement", "agreement"]),
  title: z.string(),
  body: z.string(),
  effective_from: z.string(),
  effective_until: z.string().nullable(),
  limits: z.array(
    z.strictObject({
      key: z.string(),
      label: z.string(),
      value: z.number(),
      unit: z.enum(["minutes", "hours", "days", "times"]),
    }),
  ),
  documents: z.array(
    z.strictObject({
      attachment_id: z.string(),
      sha256: z.string(),
      file_name: z.string(),
      content_type: z.string(),
      byte_size: z.number(),
    }),
  ),
  renewal: z.strictObject({ owner_employee_id: z.string(), notice_days: z.number() }).nullable(),
  amendment_summary: z.string().nullable(),
  change: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("drafted") }),
    z.strictObject({ type: z.literal("established"), application_number: z.number() }),
    z.strictObject({ type: z.literal("cancelled") }),
  ]),
  reason: z.string(),
  status: z.enum(["draft", "established", "cancelled"]),
  drafted_by: z.uuid(),
  version: z.number().int().positive().nullable(),
  established: z
    .strictObject({
      version: z.number().int().positive(),
      revision: z.number().int().positive(),
      application_number: z.number().int().positive().max(2147483647),
      effective_from: z.iso.date(),
      effective_until: z.iso.date().nullable(),
    })
    .nullable(),
})

type RegulationQuery = CatalogQuery &
  Readonly<{
    status?: RegulationEntity["status"]
    kind?: RegulationChangeValue["kind"]
    /** 最後に確定した版の終了日がこの日までの規程に絞る。協定の更新の時期を探すのに使う。 */
    expires_by?: string
  }>

export class RegulationRepository {
  constructor(private readonly c: Context) {}

  /** 検索語は題名に一致させる。下書きの版には、承認に回す本文を付ける。 */
  async list(query: RegulationQuery) {
    const conditions: SQL[] = []

    if (query.status !== undefined) {
      conditions.push(sql`json_extract(current.snapshot_json, '$.status') = ${query.status}`)
    }

    if (query.kind !== undefined) {
      conditions.push(sql`json_extract(current.snapshot_json, '$.kind') = ${query.kind}`)
    }

    if (query.expires_by !== undefined) {
      conditions.push(
        sql`json_extract(current.snapshot_json, '$.established.effective_until') <= ${query.expires_by}`,
      )
    }

    const rows = await this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(json_extract(current.snapshot_json, '$.title')), lower(${search})) > 0`,
        scope: conditions.length ? sql.join(conditions, sql` AND `) : undefined,
      },
      query,
    )

    return rows.map((row) => {
      const snapshot = omitKeys(row, [
        "record_id",
        "revision",
        "actor_account_id",
        "recorded_at",
        "request_id",
      ])

      const regulation = this.restore({ ...snapshot, expected_revision: row.revision - 1 })

      return { ...row, approval_payload: regulation.approvalPayload }
    })
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(regulations, {
      id,
      key,
      compare: "latest",
    })

    return {
      replay: loaded.replay ? this.parse(loaded.replay) : null,
      latest: loaded.current ? this.parse(loaded.current) : null,
      recordedAt: loaded.current?.recorded_at ?? null,
    }
  }

  /** 最新の版と、指定した版を一度に読む。版を指定しなければ最新の版だけを読む。 */
  async find(id: string, revision: number | null) {
    const read = (condition: SQL | undefined) =>
      toD1Statement(
        this.c.env.DB,
        new QueryBuilder()
          .select({ revision: regulations.revision, snapshot_json: regulations.snapshotJson })
          .from(regulations)
          .where(and(eq(regulations.recordId, id), condition))
          .orderBy(desc(regulations.revision))
          .limit(1),
      )

    const batch2 = await this.c.env.DB.batch<{ revision: number; snapshot_json: string }>([
      read(undefined),
      read(revision === null ? sql`0` : eq(regulations.revision, revision)),
      ...this.c.var.revisions.access.guards,
    ])

    const head = batch2[0]
    const picked = batch2[1]
    const latest = head?.results[0]
    const chosen = picked?.results[0]

    return {
      head: latest ? this.parse(latest) : null,
      target: chosen ? this.parse(chosen) : null,
    }
  }

  /** ある日に有効な確定の版と、その日までに記録した取り消していない周知の最初の日。規程と版の順に並べる。 */
  async listEffective(
    query: Readonly<{ on: string; kind?: RegulationChangeValue["kind"]; limit: number }>,
  ) {
    const kind = query.kind ?? null

    const statement = toD1Statement(
      this.c.env.DB,
      sql`SELECT version.snapshot_json AS snapshot_json,
        (SELECT min(notice.${sql.identifier(events.occurredOn.name)}) FROM ${events} notice
          WHERE notice.${sql.identifier(events.regulationId.name)} = version.record_id
            AND notice.${sql.identifier(events.revision.name)} = version.revision
            AND notice.${sql.identifier(events.kind.name)} = 'notified'
            AND notice.${sql.identifier(events.occurredOn.name)} <= ${query.on}
            AND NOT EXISTS (SELECT 1 FROM ${events} retraction
              WHERE retraction.${sql.identifier(events.retractsId.name)} = notice.${sql.identifier(events.id.name)})
        ) AS notified_on
      FROM ${regulations} version
      WHERE json_extract(version.snapshot_json, '$.status') = 'established'
        AND json_extract(version.snapshot_json, '$.effective_from') <= ${query.on}
        AND (json_type(version.snapshot_json, '$.effective_until') = 'null'
          OR json_extract(version.snapshot_json, '$.effective_until') >= ${query.on})
        AND (${kind} IS NULL OR json_extract(version.snapshot_json, '$.kind') = ${kind})
      ORDER BY version.record_id, version.revision
      LIMIT ${query.limit}`,
    )

    const result = (
      await this.c.env.DB.batch<{ snapshot_json: string; notified_on: string | null }>([statement])
    )[0]

    return (result?.results ?? []).map((row) => ({
      regulation: this.parse(row),
      notified_on: row.notified_on,
    }))
  }

  /** 版を足し、新しく足す原本をSystemの添付の内容と名前で固定して、同じバッチで紐付ける。 */
  async save(regulation: RegulationEntity, key: string) {
    const references =
      regulation.addedDocuments.length > 0
        ? await new RegulationAttachmentAdapter(this.c).documents({
            added: regulation.addedDocuments,
            accountId: this.c.var.revisions.access.accountId,
            now: this.c.var.revisions.access.now,
          })
        : []

    if (references instanceof ApplicationError) {
      return references
    }

    return this.c.var.revisions.save(storage, {
      command: this.toRow(regulation),
      key,
      references,
    })
  }

  private toRow(regulation: RegulationEntity): z.infer<typeof rowSchema> {
    return {
      id: regulation.id,
      expected_revision: regulation.version.expected_revision,
      kind: regulation.version.kind,
      title: regulation.version.title,
      body: regulation.version.body,
      effective_from: regulation.version.effective_from,
      effective_until: regulation.version.effective_until,
      limits: regulation.version.limits,
      documents: regulation.version.documents,
      renewal: regulation.version.renewal,
      amendment_summary: regulation.version.amendment_summary,
      change: regulation.version.change,
      reason: regulation.version.reason,
      status: regulation.status,
      drafted_by: regulation.draftedBy,
      version: regulation.establishedVersion,
      established: regulation.established,
    }
  }

  private parse(row: Readonly<{ snapshot_json: string }>) {
    return this.restore(JSON.parse(row.snapshot_json))
  }

  /** 保存したJSONから規程の版を組み立てる。状態と通し番号は版から決まるので、食い違う行は壊れた記録として断る。 */
  private restore(stored: unknown) {
    const row = rowSchema.parse(stored)

    const regulation = new RegulationEntity({
      version: new RegulationChangeValue(
        omitKeys(row, ["status", "drafted_by", "version", "established"]),
      ),
      draftedBy: row.drafted_by,
      established: row.established,
      addedDocuments: [],
    })

    if (regulation.status !== row.status || regulation.establishedVersion !== row.version) {
      throw new Error("inconsistent regulation")
    }

    return regulation
  }
}
