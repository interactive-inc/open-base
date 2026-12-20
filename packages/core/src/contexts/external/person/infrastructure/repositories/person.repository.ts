import { and, asc, eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import {
  personHeads as heads,
  personLinks as links,
  personRevisions as people,
} from "@open-base/core/database/schema/external/person/people"
import {
  personCommandSchema,
  type PersonCommand,
} from "@open-base/core/external/person/domain/person-command"
import type { PersonEntity } from "@open-base/core/external/person/domain/entities/person.entity"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import type { CatalogQuery, CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { isLatestCatalogRevision } from "@open-base/core/lib/d1/is-latest-catalog-revision"
import type { ExternalLink } from "@open-base/core/lib/validation/external-link.schema"
import { deleteCatalogRecord } from "@open-base/core/lib/d1/delete-catalog-record"
import type { CatalogDeletionCommand } from "@open-base/core/lib/validation/catalog-deletion.schema"

const storage = { table: people, target: "person", head: heads }
const parse = (row: { snapshot_json: string }) =>
  personCommandSchema.parse(JSON.parse(row.snapshot_json))

export class PersonRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /**
   * 検索語は氏名、読み、別名に一致させる。外部リンクを渡すと、最新の版がその外部リンクを持つ人物だけを返す。読んだ識別子
   * と版だけを監査に残し、氏名、検索語、外部リンクは残さない。
   */
  list(query: CatalogQuery & { link?: ExternalLink }) {
    const { link } = query
    return readCatalogRevisions<PersonCommand>(
      this.c,
      {
        ...storage,
        scope: link
          ? sql`current.record_id IN ${new QueryBuilder()
              .select({ id: links.personId })
              .from(links)
              .where(and(eq(links.kind, link.kind), eq(links.externalId, link.id)))}`
          : undefined,
        predicate: (search) =>
          sql`(instr(lower(coalesce(json_extract(current.snapshot_json, '$.kana'), '')), lower(${search})) > 0 OR EXISTS (SELECT 1 FROM json_each(current.snapshot_json, '$.aliases') alias WHERE instr(lower(alias.value), lower(${search})) > 0))`,
      },
      query,
    )
  }

  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, people, {
      id,
      key,
      compare: "latest",
      head: heads,
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  /** 渡した外部リンクのどれかを最新の版に持つ人物の最新の版。一つの外部リンクは一人の人物にだけ属する。 */
  async findByLinks(wanted: readonly ExternalLink[]) {
    if (wanted.length === 0) return []
    const statement = toD1Statement(
      this.c.db,
      new QueryBuilder()
        .selectDistinct({ snapshot_json: people.snapshotJson })
        .from(links)
        .innerJoin(
          people,
          and(eq(people.recordId, links.personId), eq(people.revision, links.revision)),
        )
        .where(
          sql`(${links.kind}, ${links.externalId}) IN (SELECT json_extract(wanted.value, '$.kind'), json_extract(wanted.value, '$.id') FROM json_each(${JSON.stringify(wanted)}) wanted)`,
        )
        .orderBy(asc(people.recordId)),
    )
    const [result] = await this.c.db.batch<{ snapshot_json: string }>([statement, ...this.c.guards])
    return (result?.results ?? []).map(parse)
  }

  /** 人物の最新の版が読んだ版のままであることを、保存と同じバッチで確かめる文。 */
  requireLatestRevision(id: string, revision: number) {
    return batchGuard(this.c.db, isLatestCatalogRevision(storage, { recordId: id, revision }))
  }

  /** 保存せずに返す人物の識別子と版を監査に残す。氏名と外部リンクは残さない。 */
  disclose(records: ReadonlyArray<{ id: string; revision: number }>) {
    return this.c.disclose(storage.target, records)
  }

  /**
   * 人物が記録されているか。保存の前に失敗の理由を返すための読み取りで、保存の時に残っていることはメモのtriggerと、
   * 他の業務の `requireKnownPerson` の文が確かめる。
   */
  async exists(id: string) {
    const statement = toD1Statement(
      this.c.db,
      new QueryBuilder()
        .select({ one: sql<number>`1` })
        .from(people)
        .where(eq(people.recordId, id))
        .limit(1),
    )
    const [result] = await this.c.db.batch([statement, ...this.c.guards])
    return (result?.results.length ?? 0) > 0
  }

  /** 版を一つ足す。`after` は版を記録した後に同じバッチで流す文（足した版を指す登録の受付など）。 */
  save(
    person: PersonEntity,
    key: string,
    references: readonly D1PreparedStatement[],
    after: readonly D1PreparedStatement[] = [],
  ) {
    return saveCatalogRevision(this.c, storage, {
      command: person.snapshot,
      key,
      references,
      after,
    })
  }

  /**
   * 人物を全ての版ごと消し、消したことを同じバッチで監査に残す。メモが指す人物は trigger が拒否し、他の業務からの参照は
   * `references` で確かめる。消した版の外部リンクの写しと登録の受付は trigger が一緒に消す。
   */
  delete(command: CatalogDeletionCommand, references: readonly D1PreparedStatement[]) {
    return deleteCatalogRecord(this.c, storage, { ...command, references })
  }
}
