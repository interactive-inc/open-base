import { and, eq, sql, type SQL } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { documentCatalogRevisions } from "@open-base/core/database/schema/knowledge/document/documents"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import {
  articleSnapshotSchema,
  type ArticleEntity,
  type ArticleSnapshot,
} from "@open-base/core/knowledge/document/domain/entities/article.entity"
import type { ArticleCommand } from "@open-base/core/knowledge/document/domain/article-command"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import { deleteCatalogRecord } from "@open-base/core/lib/d1/delete-catalog-record"
import type { CatalogDeletionCommand } from "@open-base/core/lib/validation/catalog-deletion.schema"
import type { CatalogStorageContext, CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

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
  constructor(
    private readonly context: CatalogStorageContext,
    private readonly employeeId: string,
    private readonly today: string,
  ) {}
  async list(query: CatalogQuery & { as_of?: string; subject?: string }) {
    const day = query.as_of ?? this.today
    const who = this.employeeId
    const subject = query.subject ?? ""
    const rows = await readCatalogRevisions<ArticleSnapshot>(
      this.context,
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
 AND (${subject}='' OR json_extract(current.snapshot_json,'$.content.subject')=${subject})
 AND ((${query.id ?? null} IS NOT NULL AND json_extract(current.snapshot_json,'$.owner_id')=${who}) OR
 (json_extract(current.snapshot_json,'$.status')='published' AND ${effective("current", day)}))
 AND ${sourcesVisible(sql`json_extract(current.snapshot_json,'$.content.sources')`, who, day)}`,
      },
      query,
    )
    return rows.map((row) => {
      if (row.owner_id === this.employeeId) return row
      const { readers: _readers, ...content } = row.content
      return { ...row, content }
    })
  }
  async load(command: ArticleCommand, key: string) {
    const { db, guards, accountId } = this.context
    const table = documentCatalogRevisions
    const [replay, latest] = await db.batch<{ snapshot_json: string; revision: number }>([
      toD1Statement(
        db,
        new QueryBuilder()
          .select({ revision: table.revision, snapshot_json: table.snapshotJson })
          .from(table)
          .where(
            and(
              eq(table.actorAccountId, accountId),
              eq(table.idempotencyKey, key),
              sql`json_extract(${table.snapshotJson},'$.editor_id')=${this.employeeId}`,
            ),
          ),
      ),
      toD1Statement(
        db,
        sql`SELECT revision,snapshot_json FROM ${table} current WHERE record_id=${command.id}
 AND revision=(SELECT max(revision) FROM ${table} WHERE record_id=${command.id})
 AND ${audience("current", this.employeeId)}`,
      ),
      ...guards,
    ])
    const saved = replay?.results[0],
      current = latest?.results[0]
    const parse = (row: { snapshot_json: string }) =>
      articleSnapshotSchema.parse(JSON.parse(row.snapshot_json))
    return {
      replay: saved ? { snapshot: parse(saved), revision: saved.revision } : null,
      previous: current ? parse(current) : null,
    }
  }
  save(article: ArticleEntity, key: string) {
    const { snapshot } = article
    if (snapshot.editor_id !== this.employeeId) throw new Error("invalid_editor")
    const references =
      snapshot.action === "withdraw" || !snapshot.content.sources.length
        ? []
        : [
            toD1Statement(
              this.context.db,
              sql`SELECT CASE WHEN ${sourcesVisible(
                sql`${JSON.stringify(snapshot.content.sources)}`,
                this.employeeId,
                this.today,
              )} THEN 1 ELSE json_extract('', '$') END AS ok`,
            ),
          ]
    return saveCatalogRevision(this.context, storage, { command: snapshot, key, references })
  }
  /** 作成した人に見える最新の版。消す前に、決定の記録かと読んだ版を確かめる。 */
  async latest(id: string) {
    const { db, guards } = this.context
    const table = documentCatalogRevisions
    const [result] = await db.batch<{ snapshot_json: string; revision: number }>([
      toD1Statement(
        db,
        sql`SELECT revision,snapshot_json FROM ${table} current WHERE record_id=${id}
 AND revision=(SELECT max(revision) FROM ${table} WHERE record_id=${id})
 AND json_extract(current.snapshot_json,'$.owner_id')=${this.employeeId}`,
      ),
      ...guards,
    ])
    const row = result?.results[0]
    return row
      ? {
          revision: row.revision,
          snapshot: articleSnapshotSchema.parse(JSON.parse(row.snapshot_json)),
        }
      : null
  }
  /**
   * 作成した人の資料を全ての版ごと消し、消したことを同じバッチで監査に残す。他の人の資料は無いものとして扱う。決定の記録と、
   * 他の資料が出典に挙げる資料は、triggerが削除を拒否する。
   */
  delete(command: CatalogDeletionCommand) {
    return deleteCatalogRecord(this.context, storage, {
      ...command,
      owner: sql`json_extract(${documentCatalogRevisions.snapshotJson},'$.owner_id')=${this.employeeId}`,
    })
  }
}
