import { sourceVerificationSchema } from "@open-base/core/lib/validation/source-verification.schema"
import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, asc, eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import {
  personHeads as heads,
  personLinks as links,
  personRevisions as people,
} from "@open-base/core/database/schema/external/person"
import { PersonChangeValue } from "@open-base/core/external/person/domain/values/person-change.value"
import { PersonEntity } from "@open-base/core/external/person/domain/entities/person.entity"
import type { PersonRegistrationEntity } from "@open-base/core/external/person/domain/entities/person-registration.entity"
import { PersonRegistrationRepository } from "@open-base/core/external/person/infrastructure/repositories/person-registration.repository"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

/** 保存した版のJSONの形。`expected_revision` は一つ前の版の番号を表す。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  name: z.string(),
  kana: z.string().nullable(),
  status: z.enum(["active", "inactive"]),
  aliases: z.array(z.string()).optional(),
  links: z.array(z.strictObject({ kind: z.string(), id: z.string() })).optional(),
  reason: z.string().optional(),
  verification: sourceVerificationSchema.optional(),
})

const storage = { table: people, target: "person", head: heads }

export class PersonRepository {
  constructor(private readonly c: Context) {}

  /**
   * 検索語は氏名、読み、別名に一致させる。識別子を並べると、そのどれかの人物だけを、外部リンクを渡すと、最新の版がその
   * 外部リンクを持つ人物だけを返す。読んだ識別子と版だけを監査に残し、氏名、検索語、外部リンクは残さない。
   */
  async list(query: CatalogQuery & Readonly<{ link?: Readonly<{ kind: string; id: string }> }>) {
    const rows = await this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        scope: and(
          query.link &&
            sql`current.record_id IN ${new QueryBuilder()
              .select({ id: links.personId })
              .from(links)
              .where(and(eq(links.kind, query.link.kind), eq(links.externalId, query.link.id)))}`,
        ),
        predicate: (search) =>
          sql`(instr(lower(coalesce(json_extract(current.snapshot_json, '$.kana'), '')), lower(${search})) > 0 OR EXISTS (SELECT 1 FROM json_each(current.snapshot_json, '$.aliases') alias WHERE instr(lower(alias.value), lower(${search})) > 0))`,
      },
      query,
    )

    // 確かめていない版は null で返す。
    return rows.map((row) => ({ ...row, verification: row.verification ?? null }))
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(people, {
      id,
      key,
      compare: "latest",
      head: heads,
    })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /** 渡した外部リンクのどれかを最新の版に持つ人物の最新の版。一つの外部リンクは一人の人物にだけ属する。 */
  async findByLinks(wanted: ReadonlyArray<Readonly<{ kind: string; id: string }>>) {
    if (wanted.length === 0) {
      return []
    }

    const statement = toD1Statement(
      this.c.env.DB,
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

    const result = (
      await this.c.env.DB.batch<{ snapshot_json: string }>([
        statement,
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return (result?.results ?? []).map((row) => this.restore(row))
  }

  /** 保存せずに返す人物の識別子と版を監査に残す。氏名と外部リンクは残さない。 */
  disclose(records: ReadonlyArray<{ id: string; revision: number }>) {
    return this.c.var.revisions.access.disclose(storage.target, records)
  }

  /**
   * 人物が記録されているか。保存の前に失敗の理由を返すための読み取りで、保存の時に残っていることはメモのtriggerが
   * 確かめる。
   */
  async exists(id: string) {
    const statement = toD1Statement(
      this.c.env.DB,
      new QueryBuilder()
        .select({ one: sql<number>`1` })
        .from(people)
        .where(eq(people.recordId, id))
        .limit(1),
    )

    const result = (
      await this.c.env.DB.batch([statement, ...this.c.var.revisions.access.guards])
    )[0]

    return (result?.results.length ?? 0) > 0
  }

  /** 版を一つ足す。登録で足す版は、足した版を指す受付を同じバッチで記録する。 */
  save(person: PersonEntity, key: string, receipt?: PersonRegistrationEntity) {
    return this.c.var.revisions.save(storage, {
      command: this.toRow(person),
      key,
      after: receipt ? [new PersonRegistrationRepository(this.c).prepareSave(receipt)] : [],
    })
  }

  /**
   * 人物を全ての版ごと消し、消したことを同じバッチで監査に残す。メモが指す人物は trigger が拒否する。
   * 消した版の外部リンクの写しと登録の受付は trigger が一緒に消す。
   */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
    })
  }

  private toRow(person: PersonEntity): z.infer<typeof rowSchema> {
    return {
      id: person.id,
      expected_revision: person.version.expected_revision,
      name: person.version.name,
      kana: person.version.kana,
      status: person.version.status,
      aliases: person.version.aliases,
      links: person.version.links,
      reason: person.version.reason,
      verification: person.version.verification,
    }
  }

  private restore(row: Readonly<{ snapshot_json: string }>) {
    return new PersonEntity({
      version: new PersonChangeValue(rowSchema.parse(JSON.parse(row.snapshot_json))),
    })
  }
}
