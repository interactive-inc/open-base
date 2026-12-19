import {
  articleSnapshotSchema,
  type ArticleEntity,
  type ArticleSnapshot,
} from "@/contexts/knowledge/document/domain/entities/article.entity"
import type { ArticleCommand } from "@/contexts/knowledge/document/domain/article-command"
import { readCatalogRevisions } from "@/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@/lib/d1/save-catalog-revision"
import type { CatalogStorageContext, CatalogQuery } from "@/lib/d1/catalog-storage"

const storage = { table: "document_catalog_revisions", target: "article" }
function audience(row: string, who: string) {
  return `(json_extract(${row}.snapshot_json,'$.owner_id')=${who} OR
 (json_extract(${row}.snapshot_json,'$.status')='published' AND
 EXISTS(SELECT 1 FROM json_each(${row}.snapshot_json,'$.content.readers') reader WHERE reader.value=${who})))`
}
function effective(row: string, day: string) {
  return `(json_extract(${row}.snapshot_json,'$.content.effective_from')<=${day}
 AND coalesce(json_extract(${row}.snapshot_json,'$.content.effective_until'),'~')>${day})`
}
function sourcesVisible(sources: string, who: string, day: string) {
  return `NOT EXISTS(SELECT 1 FROM json_each(${sources}) link WHERE NOT EXISTS(
 SELECT 1 FROM document_catalog_revisions src
 WHERE src.record_id=json_extract(link.value,'$.id') AND src.revision=json_extract(link.value,'$.revision')
 AND src.revision=(SELECT max(latest.revision) FROM document_catalog_revisions latest WHERE latest.record_id=src.record_id)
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
    const rows = await readCatalogRevisions<ArticleSnapshot>(
      this.context,
      {
        ...storage,
        predicate: `instr(lower(json_extract(current.snapshot_json,'$.content.name')),lower(?2))>0
 OR instr(lower(json_extract(current.snapshot_json,'$.content.body')),lower(?2))>0
 OR json_extract(current.snapshot_json,'$.content.kind')=?2`,
        scope: {
          predicate: `${audience("current", "?6")}
 AND EXISTS(SELECT 1 FROM document_catalog_revisions head WHERE head.record_id=current.record_id
 AND head.revision=(SELECT max(revision) FROM document_catalog_revisions x WHERE x.record_id=head.record_id)
 AND ${audience("head", "?6")})
 AND (?8='' OR json_extract(current.snapshot_json,'$.content.subject')=?8)
 AND ((?1 IS NOT NULL AND json_extract(current.snapshot_json,'$.owner_id')=?6) OR
 (json_extract(current.snapshot_json,'$.status')='published' AND ${effective("current", "?7")}))
 AND ${sourcesVisible("json_extract(current.snapshot_json,'$.content.sources')", "?6", "?7")}`,
          values: [this.employeeId, day, query.subject ?? ""],
        },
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
    const [replay, latest] = await db.batch<{ snapshot_json: string; revision: number }>([
      db
        .prepare(
          "SELECT revision,snapshot_json FROM document_catalog_revisions WHERE actor_account_id=? AND idempotency_key=? AND json_extract(snapshot_json,'$.editor_id')=?",
        )
        .bind(accountId, key, this.employeeId),
      db
        .prepare(`SELECT revision,snapshot_json FROM document_catalog_revisions current WHERE record_id=?1
 AND revision=(SELECT max(revision) FROM document_catalog_revisions WHERE record_id=?1)
 AND ${audience("current", "?2")}`)
        .bind(command.id, this.employeeId),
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
            this.context.db
              .prepare(
                `SELECT CASE WHEN ${sourcesVisible("?1", "?2", "?3")} THEN 1 ELSE json_extract('', '$') END AS ok`,
              )
              .bind(JSON.stringify(snapshot.content.sources), this.employeeId, this.today),
          ]
    return saveCatalogRevision(this.context, storage, { command: snapshot, key, references })
  }
}
