import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import {
  companyOrganizations,
  companyResourceRevisions,
} from "@open-base/core/database/schema/company/revision"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { CompanyChangeRecordEntity } from "@open-base/core/company/revision/domain/entities/company-change-record.entity"
import { CompanySnapshotRevisionError } from "@open-base/core/company/kernel/domain/errors"
import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"

/** 台帳の版の行。根拠はJSONの文字列で持つ。 */
const rowSchema = z.object({
  organization_revision: z.number(),
  resource_type: z.enum(ResourceRevisionValue.types),
  resource_id: z.string(),
  revision: z.number(),
  command_id: z.string(),
  actor_account_id: z.string(),
  reason: z.string(),
  evidence_references_json: z.string(),
  corrects_revision: z.number().nullable(),
  state: z.enum(["active", "void"]),
  effective_from: z.string(),
  effective_to: z.string().nullable(),
  recorded_at: z.number(),
})

type Props = Readonly<{
  organizationId: string
  afterRevision: number
  afterType: string | null
  afterId: string | null
  afterResourceRevision: number | null
  throughRevision: number | null
  limit: number
  visibleTypes?: ReadonlyArray<ResourceRevisionValue["type"]>
}>

/** 同じ会社版の複数変更も、資源の順序を含む再開位置から取得する。 */
export class CompanyChangeFeedRepository {
  constructor(private readonly c: Context) {}

  async list(props: Props) {
    try {
      const pages = await this.c.env.DB.batch([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT revision FROM ${companyOrganizations} WHERE id = ${props.organizationId}`,
        ),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT organization_revision, resource_type, resource_id, revision,
            command_id, actor_account_id, reason, evidence_references_json, corrects_revision, state,
            effective_from, effective_to, recorded_at
          FROM ${companyResourceRevisions}
          WHERE organization_id = ${props.organizationId}
            AND organization_revision <= coalesce(${props.throughRevision}, (SELECT revision FROM ${companyOrganizations} WHERE id = ${props.organizationId}))
            AND (resource_type IN (SELECT value FROM json_each(${JSON.stringify(props.visibleTypes ?? ResourceRevisionValue.types)}))
              OR resource_type NOT IN (SELECT value FROM json_each(${JSON.stringify(ResourceRevisionValue.types)})))
            AND (organization_revision > ${props.afterRevision} OR (
              organization_revision = ${props.afterRevision} AND ${props.afterType} IS NOT NULL AND
              (resource_type > ${props.afterType} OR (resource_type = ${props.afterType} AND (resource_id > ${props.afterId} OR (resource_id = ${props.afterId} AND revision > ${props.afterResourceRevision}))))))
          ORDER BY organization_revision, resource_type, resource_id, revision LIMIT ${props.limit + 1}`,
        ),
      ])

      const organization = z
        .array(z.object({ revision: z.number().int().nonnegative() }))
        .parse(pages[0]?.results)

      const currentRevision = organization[0]?.revision

      if (currentRevision === undefined) {
        return new Error("Company organization is unavailable")
      }

      const throughRevision = props.throughRevision ?? currentRevision

      if (throughRevision > currentRevision || props.afterRevision > throughRevision) {
        return new CompanySnapshotRevisionError()
      }

      const changes = z
        .array(rowSchema)
        .parse(pages[1]?.results)
        .map((row) => this.restore(row))

      const hasMore = changes.length > props.limit
      const visible = changes.slice(0, props.limit)
      const last = visible.at(-1)

      return {
        changes: visible,
        throughRevision,
        hasMore,
        next: {
          organizationId: props.organizationId,
          revision: hasMore && last !== undefined ? last.organization_revision : throughRevision,
          type: hasMore && last !== undefined ? last.resource_type : null,
          id: hasMore && last !== undefined ? last.resource_id : null,
          resourceRevision: hasMore && last !== undefined ? last.revision : null,
        },
      }
    } catch (cause) {
      return new Error("Company changes are unavailable", { cause })
    }
  }

  private restore(row: z.infer<typeof rowSchema>) {
    return new CompanyChangeRecordEntity({
      ...omitKeys(row, ["evidence_references_json"]),
      evidence_references: JSON.parse(row.evidence_references_json),
    })
  }
}
