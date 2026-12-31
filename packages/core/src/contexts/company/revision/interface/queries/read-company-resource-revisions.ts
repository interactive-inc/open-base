import { and, eq, sql } from "drizzle-orm"
import { companyResourceRevisions as versions } from "@open-base/core/database/schema/company/revision"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import { CompanyResourceHistoryRepository } from "@open-base/core/company/revision/infrastructure/repositories/company-resource-history.repository"

type Props = Readonly<{
  organizationId: string
  type: ResourceRevisionValue["type"]
  resourceId: string
  /** 省略すると現在の会社版までを読む。 */
  throughRevision?: number
}>

type CompanyResourceRevisions = Readonly<{
  organizationRevision: number
  resources: ReadonlyArray<
    ReturnType<ResourceRevisionValue["toProps"]> & Readonly<{ correctsRevision: number | null }>
  >
}>

/** 一資源の全ての版を、同じ会社版に固定して返す。版が無ければ null を返す。 */
export class ReadCompanyResourceRevisions {
  private static readonly maximumRevisions = 10_000

  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** 同じ会社・同じ種別の記録に限り、履歴を復元するために必要な値を一度に読む。 */
  async listVersions(
    query: Readonly<{
      organizationId: string
      type: ResourceRevisionValue["type"]
      ids: readonly string[]
    }>,
  ) {
    if (query.ids.length === 0) {
      return []
    }

    return this.c.var.database
      .select({
        id: versions.resourceId,
        revision: versions.revision,
        state: versions.state,
        effectiveFrom: versions.effectiveFrom,
        effectiveTo: versions.effectiveTo,
        attributesJson: versions.attributesJson,
        correctsRevision: versions.correctsRevision,
      })
      .from(versions)
      .where(
        and(
          eq(versions.organizationId, query.organizationId),
          eq(versions.resourceType, query.type),
          sql`${versions.resourceId} IN (SELECT value FROM json_each(${JSON.stringify(query.ids)}))`,
        ),
      )
      .orderBy(versions.resourceId, versions.revision)
  }

  async execute(props: Props): Promise<CompanyResourceRevisions | null | Error> {
    const repository = new CompanyResourceHistoryRepository(this.c)
    const resources: Array<CompanyResourceRevisions["resources"][number]> = []
    let afterRevision = 0
    let organizationRevision = props.throughRevision

    while (true) {
      const page = await repository.list({
        organizationId: props.organizationId,
        type: props.type,
        id: props.resourceId,
        afterRevision,
        throughRevision: organizationRevision ?? null,
        limit: 100,
      })

      if (page instanceof Error) {
        return page
      }

      organizationRevision = page.throughRevision

      resources.push(
        ...page.data.map((row) => ({
          ...row.resource,
          correctsRevision: row.change.corrects_revision,
        })),
      )

      if (!page.hasMore) {
        break
      }

      if (
        resources.length >= ReadCompanyResourceRevisions.maximumRevisions ||
        page.nextAfterRevision <= afterRevision
      ) {
        return new CompanyResourceValidationError("invalid_resource")
      }

      afterRevision = page.nextAfterRevision
    }

    return resources.length === 0 ? null : { organizationRevision, resources }
  }
}
