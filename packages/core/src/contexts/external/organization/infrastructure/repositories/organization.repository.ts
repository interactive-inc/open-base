import { z } from "zod"
import { corporateNumberRules } from "@open-base/core/external/organization/lib/corporate-number-rules"
import { externalLinksSchema } from "@open-base/core/lib/validation/external-link.schema"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, asc, eq, ne, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import {
  organizationHeads as heads,
  organizationLinks as links,
  organizationRevisions as organizations,
} from "@open-base/core/database/schema/external/organization"
import type { OrganizationEntity } from "@open-base/core/external/organization/domain/entities/organization.entity"
import type { OrganizationRegistrationEntity } from "@open-base/core/external/organization/domain/entities/organization-registration.entity"
import { OrganizationRegistrationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-registration.repository"
import { isLatestCatalogRevision } from "@open-base/core/lib/d1/is-latest-catalog-revision"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { ExternalLink } from "@open-base/core/lib/validation/external-link.schema"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const name = z.string().trim().min(1).max(200)

/** 理由。省ける。書いたときは版に残す。 */
const reason = z.string().trim().min(1).max(3000).optional()

/** 保存した一つの版。`expected_revision` は一つ前の版の番号を表す。 */
const recordSchema = z.strictObject({
  id,
  expected_revision: revision,
  name,
  aliases: z
    .array(name)
    .max(20)
    .refine((items) => new Set(items).size === items.length, "duplicate aliases"),
  links: externalLinksSchema.optional(),
  corporate_number: z
    .string()
    .refine(corporateNumberRules.isCorporateNumber, "invalid corporate number")
    .nullable(),
  status: z.enum(["active", "inactive"]),
  reason,
})

type OrganizationRecord = z.infer<typeof recordSchema>

const storage = { table: organizations, target: "organization", head: heads }
const parse = (row: { snapshot_json: string }) => recordSchema.parse(JSON.parse(row.snapshot_json))

export class OrganizationRepository {
  constructor(private readonly c: Context) {}

  /**
   * 検索語は名称、別名、法人番号に一致させる。外部リンクを渡すと、最新の版がその外部リンクを持つ組織だけを返す。読んだ
   * 識別子と版を監査に残し、外部リンクは残さない。
   */
  list(query: CatalogQuery & { link?: ExternalLink }) {
    const link = query.link

    return this.c.var.revisions.read<OrganizationRecord>(
      {
        ...storage,
        scope: link
          ? sql`current.record_id IN ${new QueryBuilder()
              .select({ id: links.organizationId })
              .from(links)
              .where(and(eq(links.kind, link.kind), eq(links.externalId, link.id)))}`
          : undefined,
        predicate: (search) =>
          sql`(EXISTS (SELECT 1 FROM json_each(current.snapshot_json, '$.aliases') alias WHERE instr(lower(alias.value), lower(${search})) > 0) OR json_extract(current.snapshot_json, '$.corporate_number') = ${search})`,
      },
      query,
    )
  }

  /** 同じ冪等キーで記録した版と最新の版を読む。 */
  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(organizations, {
      id,
      key,
      compare: "latest",
      head: heads,
    })

    const replay = loaded.replay
    const current = loaded.current

    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  /** 渡した外部リンクのどれかを最新の版に持つ組織の最新の版。一つの外部リンクは一つの組織にだけ属する。 */
  async findByLinks(wanted: readonly ExternalLink[]) {
    if (wanted.length === 0) {
      return []
    }

    const statement = toD1Statement(
      this.c.env.DB,
      new QueryBuilder()
        .selectDistinct({ snapshot_json: organizations.snapshotJson })
        .from(links)
        .innerJoin(
          organizations,
          and(
            eq(organizations.recordId, links.organizationId),
            eq(organizations.revision, links.revision),
          ),
        )
        .where(
          sql`(${links.kind}, ${links.externalId}) IN (SELECT json_extract(wanted.value, '$.kind'), json_extract(wanted.value, '$.id') FROM json_each(${JSON.stringify(wanted)}) wanted)`,
        )
        .orderBy(asc(organizations.recordId)),
    )

    const result = (
      await this.c.env.DB.batch<{ snapshot_json: string }>([
        statement,
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return (result?.results ?? []).map(parse)
  }

  /** 保存せずに返す組織の識別子と版を監査に残す。外部リンクは残さない。 */
  disclose(records: ReadonlyArray<{ id: string; revision: number }>) {
    return this.c.var.revisions.access.disclose(storage.target, records)
  }

  /**
   * 組織が記録されているか。保存の前に失敗の理由を返すための読み取りで、保存の時に残っていることは部署とメモのtrigger
   * が確かめる。
   */
  async exists(id: string) {
    const statement = toD1Statement(
      this.c.env.DB,
      new QueryBuilder()
        .select({ one: sql<number>`1` })
        .from(organizations)
        .where(eq(organizations.recordId, id))
        .limit(1),
    )

    const result = (
      await this.c.env.DB.batch([statement, ...this.c.var.revisions.access.guards])
    )[0]

    return (result?.results.length ?? 0) > 0
  }

  /** 別の組織の最新の版が同じ法人番号を持つか。 */
  async isCorporateNumberTaken(id: string, corporateNumber: string) {
    const statement = toD1Statement(
      this.c.env.DB,
      new QueryBuilder()
        .select({ one: sql<number>`1` })
        .from(organizations)
        .where(
          and(
            ne(organizations.recordId, id),
            sql`json_extract(${organizations.snapshotJson}, '$.corporate_number') = ${corporateNumber}`,
            isLatestCatalogRevision(storage, organizations),
          ),
        )
        .limit(1),
    )

    const result = (
      await this.c.env.DB.batch([statement, ...this.c.var.revisions.access.guards])
    )[0]

    return (result?.results.length ?? 0) > 0
  }

  /** 版を一つ足す。登録で足す版は、足した版を指す受付を同じバッチで記録する。 */
  save(organization: OrganizationEntity, key: string, receipt?: OrganizationRegistrationEntity) {
    const command = {
      id: organization.id,
      expected_revision: organization.baseRevision,
      name: organization.name,
      aliases: organization.aliases,
      corporate_number: organization.corporateNumber,
      status: organization.status,
      links: organization.links,
      reason: organization.reason,
    }

    return this.c.var.revisions.save(storage, {
      command,
      key,
      after: receipt ? [new OrganizationRegistrationRepository(this.c).prepareSave(receipt)] : [],
    })
  }

  /**
   * 組織を全ての版ごと消し、消したことを同じバッチで監査に残す。部署とメモが指す組織は trigger が拒否する。
   * 消した版の外部リンクの写しと登録の受付は trigger が一緒に消す。
   */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
    })
  }
}
