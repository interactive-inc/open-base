import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { and, eq, sql, type SQL } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { documentCatalogRevisions } from "@open-base/core/database/schema/knowledge/document"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { ArticleEntity } from "@open-base/core/knowledge/document/domain/entities/article.entity"
import { ArticleChangeValue } from "@open-base/core/knowledge/document/domain/values/article-change.value"
import { ArticleContentValue } from "@open-base/core/knowledge/document/domain/values/article-content.value"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"

/** 保存した版のJSONの形。`expected_revision` は一つ前の版の番号を表す。 */
const rowSchema = z.strictObject({
  id: z.uuid().lowercase(),
  expected_revision: z.number().int().nonnegative(),
  owner_id: z.uuid(),
  action: z.enum(["draft", "publish", "verify", "dispute", "withdraw"]),
  editor_id: z.uuid(),
  content: z.strictObject({
    kind: z.enum([
      "document",
      "minutes",
      "procedure",
      "rule",
      "decision",
      "report",
      "issue",
      "proposal",
      "summary",
    ]),
    name: z.string(),
    body: z.string(),
    origin: z.enum(["authored", "observation", "statement", "inference"]),
    attribution: z.string(),
    subject: z.string(),
    effective_from: z.string(),
    effective_until: z.string().nullable(),
    readers: z.array(z.string()),
    sources: z.array(
      z.strictObject({
        id: z.string(),
        revision: z.number(),
        locator: z.string(),
        relation: z.enum(["supports", "disputes", "answers", "replaces"]),
      }),
    ),
  }),
  content_revision: z.number().int().positive(),
  status: z.enum(["draft", "published", "withdrawn"]),
  verification: z.enum(["unchecked", "verified", "disputed"]),
  reviewer_id: z.uuid().nullable(),
  reason: z.string().optional(),
})

const storage = { table: documentCatalogRevisions, target: "article" }
function audience(row: string, who: string) {
  const r = sql.raw(row)
  return sql`(json_extract(${r}.snapshot_json,'$.owner_id')=${who} OR
 (json_extract(${r}.snapshot_json,'$.status')='published' AND
 EXISTS(SELECT 1 FROM json_each(${r}.snapshot_json,'$.content.readers') reader WHERE reader.value=${who})))`
}
function effective(row: string, day: string) {
  const r = sql.raw(row)
  return sql`(json_extract(${r}.snapshot_json,'$.content.effective_from')<=${day}
 AND coalesce(json_extract(${r}.snapshot_json,'$.content.effective_until'),'~')>${day})`
}
function sourcesVisible(sources: SQL, who: string, day: string) {
  return sql`NOT EXISTS(SELECT 1 FROM json_each(${sources}) link WHERE NOT EXISTS(
 SELECT 1 FROM ${documentCatalogRevisions} src
 WHERE src.record_id=json_extract(link.value,'$.id') AND src.revision=json_extract(link.value,'$.revision')
 AND src.revision=(SELECT max(latest.revision) FROM ${documentCatalogRevisions} latest WHERE latest.record_id=src.record_id)
 AND json_extract(src.snapshot_json,'$.status')='published'
 AND json_extract(src.snapshot_json,'$.verification')<>'disputed'
 AND json_array_length(src.snapshot_json,'$.content.sources')=0
 AND ${audience("src", who)} AND ${effective("src", day)}
 ))`
}
export class ArticleRepository {
  constructor(private readonly c: Context) {}

  async list(
    query: CatalogQuery & {
      as_of?: string
      subject?: string
      verification?: "verified" | "disputed" | "unchecked"
      source_id?: string
    },
  ) {
    const day = query.as_of ?? this.c.var.revisions.today
    const who = this.c.var.revisions.employeeId
    const subject = query.subject ?? ""

    const rows = await this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(json_extract(current.snapshot_json,'$.content.name')),lower(${search}))>0
 OR instr(lower(json_extract(current.snapshot_json,'$.content.body')),lower(${search}))>0
 OR json_extract(current.snapshot_json,'$.content.kind')=${search}`,
        scope: sql`${audience("current", who)}
 AND EXISTS(SELECT 1 FROM ${documentCatalogRevisions} head WHERE head.record_id=current.record_id
 AND head.revision=(SELECT max(revision) FROM ${documentCatalogRevisions} x WHERE x.record_id=head.record_id)
 AND ${audience("head", who)})
 ${query.verification ? sql`AND json_extract(current.snapshot_json,'$.verification')=${query.verification}` : sql``}
 ${query.source_id ? sql`AND EXISTS (SELECT 1 FROM json_each(current.snapshot_json,'$.content.sources') cited WHERE json_extract(cited.value,'$.id')=${query.source_id})` : sql``}
 AND (${subject}='' OR json_extract(current.snapshot_json,'$.content.subject')=${subject})
 AND ((${query.id ?? null} IS NOT NULL AND json_extract(current.snapshot_json,'$.owner_id')=${who}) OR
 (json_extract(current.snapshot_json,'$.status')='published' AND ${effective("current", day)}))
 AND ${sourcesVisible(sql`json_extract(current.snapshot_json,'$.content.sources')`, who, day)}`,
      },
      query,
    )

    return rows.map((row) => {
      if (row.owner_id === this.c.var.revisions.employeeId) {
        return row
      }

      const content = omitKeys(row.content, ["readers"])

      return { ...row, content }
    })
  }

  async load(id: string, key: string) {
    const db = this.c.env.DB
    const guards = this.c.var.revisions.access.guards
    const accountId = this.c.var.revisions.access.accountId
    const table = documentCatalogRevisions

    const batch = await db.batch<{ snapshot_json: string; revision: number }>([
      toD1Statement(
        db,
        new QueryBuilder()
          .select({ revision: table.revision, snapshot_json: table.snapshotJson })
          .from(table)
          .where(
            and(
              eq(table.actorAccountId, accountId),
              eq(table.idempotencyKey, key),
              sql`json_extract(${table.snapshotJson},'$.editor_id')=${this.c.var.revisions.employeeId}`,
            ),
          ),
      ),
      toD1Statement(
        db,
        sql`SELECT revision,snapshot_json FROM ${table} current WHERE record_id=${id}
 AND revision=(SELECT max(revision) FROM ${table} WHERE record_id=${id})
 AND ${audience("current", this.c.var.revisions.employeeId)}`,
      ),
      ...guards,
    ])

    const replay = batch[0]
    const latest = batch[1]

    const saved = replay?.results[0]
    const current = latest?.results[0]

    return {
      replay: saved ? this.restore(saved) : null,
      latest: current ? this.restore(current) : null,
    }
  }

  /** 出典がどれも最新の公開の版で、編集する人が今日読めるか。 */
  areSourcesVisible(sources: ReadonlyArray<Readonly<{ id: string; revision: number }>>) {
    return checkCondition(
      this.c.env.DB,
      sourcesVisible(
        sql`${JSON.stringify(sources)}`,
        this.c.var.revisions.employeeId,
        this.c.var.revisions.today,
      ),
    )
  }

  save(article: ArticleEntity, key: string) {
    if (article.editorId !== this.c.var.revisions.employeeId) {
      throw new Error("invalid_editor")
    }

    return this.c.var.revisions.save(storage, { command: this.toRow(article), key })
  }

  /** 作成した人に見える最新の版。消す前に、決定の記録かと読んだ版を確かめる。 */
  async latest(id: string) {
    const db = this.c.env.DB
    const guards = this.c.var.revisions.access.guards
    const table = documentCatalogRevisions

    const result = (
      await db.batch<{ snapshot_json: string; revision: number }>([
        toD1Statement(
          db,
          sql`SELECT revision,snapshot_json FROM ${table} current WHERE record_id=${id}
 AND revision=(SELECT max(revision) FROM ${table} WHERE record_id=${id})
 AND json_extract(current.snapshot_json,'$.owner_id')=${this.c.var.revisions.employeeId}`,
        ),
        ...guards,
      ])
    )[0]

    const row = result?.results[0]

    return row ? this.restore(row) : null
  }

  /**
   * 作成した人の資料を全ての版ごと消し、消したことを同じバッチで監査に残す。他の人の資料は無いものとして扱う。決定の記録と、
   * 他の資料が出典に挙げる資料は、triggerが削除を拒否する。
   */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
      owner: sql`json_extract(${documentCatalogRevisions.snapshotJson},'$.owner_id')=${this.c.var.revisions.employeeId}`,
    })
  }

  private toRow(article: ArticleEntity): z.infer<typeof rowSchema> {
    return {
      id: article.id,
      expected_revision: article.version.expected_revision,
      owner_id: article.ownerId,
      action: article.version.action,
      editor_id: article.editorId,
      content: article.content,
      content_revision: article.contentRevision,
      status: article.status,
      verification: article.verification,
      reviewer_id: article.reviewerId,
      reason: article.version.reason,
    }
  }

  /** 保存したJSONから資料の版を組み立てる。行はどの版にも今の内容を持つが、利用者が送ったのは下書きの版だけになる。 */
  private restore(stored: Readonly<{ snapshot_json: string }>) {
    const row = rowSchema.parse(JSON.parse(stored.snapshot_json))

    return new ArticleEntity({
      version: new ArticleChangeValue({
        id: row.id,
        expected_revision: row.expected_revision,
        action: row.action,
        content: row.action === "draft" ? row.content : undefined,
        reason: row.reason,
      }),
      ownerId: row.owner_id,
      editorId: row.editor_id,
      content: new ArticleContentValue(row.content),
      contentRevision: row.content_revision,
      status: row.status,
      verification: row.verification,
      reviewerId: row.reviewer_id,
    })
  }
}
