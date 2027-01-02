import type { Context } from "@open-base/core/lib/database/execution-context"
import { desc, eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { z } from "zod"
import { recruitmentPostingRevisions as postings } from "@open-base/core/database/schema/recruitment/recruitment"
import { PostingChangeValue } from "@open-base/core/recruitment/recruitment/domain/values/posting-change.value"
import { PostingEntity } from "@open-base/core/recruitment/recruitment/domain/entities/posting.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: postings, target: "recruitment_posting" }

const conditionsSchema = z.strictObject({
  employer: z.string(),
  duties: z.string(),
  duties_scope: z.string(),
  work_place: z.string(),
  work_place_scope: z.string(),
  contract: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("indefinite") }),
    z.strictObject({
      type: z.literal("fixed"),
      term: z.string(),
      renewal: z.string(),
      renewal_limit: z.string().nullable(),
      conversion: z.string().nullable(),
    }),
  ]),
  part_time: z.boolean(),
  dispatch: z.boolean(),
  trial_period: z.string().nullable(),
  hours: z.string(),
  holidays: z.string(),
  wages: z.string(),
  insurance: z.string(),
  smoking: z.string(),
  non_regular: z
    .strictObject({
      pay_raise: z.boolean(),
      retirement_allowance: z.boolean(),
      bonus: z.boolean(),
      consultation_contact: z.string(),
      treatment_explanation: z.string(),
    })
    .nullable(),
})

const changeSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("opened") }),
  z.strictObject({ type: z.literal("revised") }),
  z.strictObject({ type: z.literal("corrected") }),
  z.strictObject({ type: z.literal("closed") }),
  z.strictObject({ type: z.literal("reopened") }),
])

/** 保存した一つの版。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  name: z.string(),
  conditions: conditionsSchema,
  stages: z.array(z.string()),
  selectors: z.array(z.string()),
  retention_days: z.number(),
  status: z.enum(["open", "closed"]),
  change: changeSchema,
  reason: z.string(),
})

/** 求人の版の保存先。求人は候補者の個人情報を持たないため、採用の参照権限があれば一覧できる。 */
export class PostingRepository {
  constructor(private readonly c: Context) {}

  list(query: CatalogQuery) {
    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) => sql`json_extract(current.snapshot_json,'$.status')=${search}`,
      },
      query,
    )
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(postings, {
      id,
      key,
      compare: "latest",
    })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /** 最新の版と、指定した版を読む。応募の保存で選考に関わる人と示した条件を確かめる。 */
  async read(id: string, revision: number) {
    const result = (
      await this.c.env.DB.batch<{ snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          new QueryBuilder()
            .select({ snapshot_json: postings.snapshotJson })
            .from(postings)
            .where(eq(postings.recordId, id))
            .orderBy(desc(postings.revision))
            .limit(1),
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const row = result?.results[0]

    if (!row) {
      return null
    }

    const shown = await this.c.var.revisions.snapshot(postings, { id, revision }, (value) =>
      this.toEntity(value),
    )

    return shown ? { latest: this.restore(row), shown } : null
  }

  save(posting: PostingEntity, key: string) {
    return this.c.var.revisions.save(storage, { command: this.toRow(posting), key })
  }

  private toRow(posting: PostingEntity): z.infer<typeof rowSchema> {
    return {
      id: posting.version.id,
      expected_revision: posting.version.expected_revision,
      name: posting.version.name,
      conditions: posting.version.conditions,
      stages: posting.version.stages,
      selectors: posting.version.selectors,
      retention_days: posting.version.retention_days,
      status: posting.version.status,
      change: posting.version.change,
      reason: posting.version.reason,
    }
  }

  private restore(row: Readonly<{ snapshot_json: string }>) {
    return this.toEntity(JSON.parse(row.snapshot_json))
  }

  private toEntity(stored: unknown) {
    return new PostingEntity({ version: new PostingChangeValue(rowSchema.parse(stored)) })
  }
}
