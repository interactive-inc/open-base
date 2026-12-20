import { eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { personRevisions as people } from "@open-base/core/database/schema/external/person/people"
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

const storage = { table: people, target: "person" }
const parse = (row: { snapshot_json: string }) =>
  personCommandSchema.parse(JSON.parse(row.snapshot_json))

export class PersonRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /** 検索語は氏名と読みに一致させる。読んだ識別子と版だけを監査に残し、氏名と検索語は残さない。 */
  list(query: CatalogQuery) {
    return readCatalogRevisions<PersonCommand>(
      this.c,
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(coalesce(json_extract(current.snapshot_json, '$.kana'), '')), lower(${search})) > 0`,
      },
      query,
    )
  }

  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, people, {
      id,
      key,
      compare: "latest",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  /** 人物が記録されているか。人物の版は消さないので、一度確かめれば保存の時にも残っている。 */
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

  save(person: PersonEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: person.snapshot, key, references })
  }
}
