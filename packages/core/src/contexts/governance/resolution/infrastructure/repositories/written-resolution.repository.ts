import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { desc, eq, sql, type SQL } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { resolutionWrittenRevisions as proposals } from "@open-base/core/database/schema/governance/resolution"
import { z } from "zod"
import { WrittenResolutionEntity } from "@open-base/core/governance/resolution/domain/entities/written-resolution.entity"
import { FrozenReferencesValue } from "@open-base/core/governance/resolution/domain/values/frozen-references.value"
import { WrittenResolutionValue } from "@open-base/core/governance/resolution/domain/values/written-resolution.value"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: proposals, target: "resolution_written" }
/** 保存した提案の版のJSONの形。内容の規則は `WrittenResolutionValue` が確かめる。 */
const rowSchema = z.strictObject({
  frozen: z.strictObject({
    officers: z.array(
      z.strictObject({
        attendee_id: z.string(),
        officer_id: z.string(),
        officer_revision: z.number(),
        kind: z.enum(["director", "auditor", "accounting_advisor"]),
        holder_type: z.enum(["person", "corporation"]),
        person_id: z.string().nullable(),
        employee_id: z.string().nullable(),
        outside: z.boolean(),
        starts_on: z.string(),
        ended_on: z.string().nullable(),
        representative: z
          .strictObject({ officer_id: z.string(), officer_revision: z.number() })
          .nullable(),
        organization_revision: z.number(),
      }),
    ),
    shareholders: z.array(
      z.strictObject({
        attendee_id: z.string(),
        shareholder_id: z.string(),
        shareholder_revision: z.number(),
      }),
    ),
  }),
  articles_revision: z.number().int().min(1).nullable(),
  id: z.string(),
  expected_revision: z.number(),
  body: z.enum(["shareholders", "board"]),
  proposed_on: z.string(),
  proposer: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("director"), officer_id: z.string() }),
    z.strictObject({ kind: z.literal("shareholder"), shareholder_id: z.string() }),
  ]),
  subject: z.string(),
  content: z.string(),
  targets: z.array(
    z.discriminatedUnion("kind", [
      z.strictObject({ id: z.string(), kind: z.literal("director"), officer_id: z.string() }),
      z.strictObject({
        id: z.string(),
        kind: z.literal("shareholder"),
        shareholder_id: z.string(),
      }),
    ]),
  ),
  auditors: z.array(z.strictObject({ id: z.string(), officer_id: z.string() })),
  status: z.enum(["proposed", "withdrawn"]),
  reason: z.string(),
})

export class WrittenResolutionRepository {
  constructor(private readonly c: Context) {}

  /** 提案の最新の版か、一つの提案のすべての版を返す。会議体で絞る。読んだ識別子と版を監査に残す。 */
  list(
    query: Readonly<{
      id?: string
      /** 監査役会の決議は省略できないので、監査役会を指した絞り込みには何も返らない。 */
      body?: "shareholders" | "board" | "audit_board"
      history: boolean
      offset: number
      limit: number
    }>,
  ) {
    const page = omitKeys(query, ["body"])

    const filters: SQL[] =
      query.body === undefined
        ? []
        : [sql`json_extract(current.snapshot_json, '$.body') = ${query.body}`]

    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: () => sql`0`,
        scope: filters.length ? sql.join(filters, sql` AND `) : undefined,
      },
      page,
    )
  }

  /** 一つの提案のすべての版を新しい順に、利用者に返す記録と提案の版の組で返す。読んだ版を監査に残す。 */
  async history(id: string) {
    const rows = await this.list({ id, history: true, offset: 0, limit: 100 })

    return rows.map((row) => {
      const stored = omitKeys(row, [
        "record_id",
        "revision",
        "actor_account_id",
        "recorded_at",
        "request_id",
      ])

      return {
        record: row,
        proposal: this.restore({ ...stored, expected_revision: row.revision - 1 }),
      }
    })
  }

  /** 提案の最新の版。記録が無ければ null。書込みの前に確かめるための読み取りで、監査には残さない。 */
  async readLatest(id: string): Promise<WrittenResolutionEntity | null> {
    const result = (
      await this.c.env.DB.batch<{ revision: number; snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          new QueryBuilder()
            .select({ revision: proposals.revision, snapshot_json: proposals.snapshotJson })
            .from(proposals)
            .where(eq(proposals.recordId, id))
            .orderBy(desc(proposals.revision))
            .limit(1),
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const row = result?.results[0]

    return row ? this.parse(row) : null
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(proposals, {
      id,
      key,
      compare: "latest",
    })

    return {
      replay: loaded.replay ? this.parse(loaded.replay) : null,
      latest: loaded.current ? this.parse(loaded.current) : null,
    }
  }

  save(proposal: WrittenResolutionEntity, key: string) {
    return this.c.var.revisions.save(storage, { command: this.toRow(proposal), key })
  }

  private toRow(proposal: WrittenResolutionEntity): z.infer<typeof rowSchema> {
    return {
      frozen: { officers: proposal.frozen.officers, shareholders: proposal.frozen.shareholders },
      articles_revision: proposal.articlesRevision,
      id: proposal.version.id,
      expected_revision: proposal.version.expected_revision,
      body: proposal.version.body,
      proposed_on: proposal.version.proposed_on,
      proposer: proposal.version.proposer,
      subject: proposal.version.subject,
      content: proposal.version.content,
      targets: proposal.version.targets,
      auditors: proposal.version.auditors,
      status: proposal.version.status,
      reason: proposal.version.reason,
    }
  }

  private parse(row: Readonly<{ snapshot_json: string }>) {
    return this.restore(JSON.parse(row.snapshot_json))
  }

  private restore(stored: unknown) {
    const row = rowSchema.parse(stored)

    return new WrittenResolutionEntity({
      version: new WrittenResolutionValue(omitKeys(row, ["frozen", "articles_revision"])),
      frozen: new FrozenReferencesValue(row.frozen),
      articlesRevision: row.articles_revision,
    })
  }
}
