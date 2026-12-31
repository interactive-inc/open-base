import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadCompanyResourceRevisions } from "@open-base/core/company/revision/interface/queries/read-company-resource-revisions"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { z } from "zod"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"

const date = z.string().refine(CalendarDateValue.isValid)

type CompanyEmploymentResourceHistoryEntry = CompanyResourceDraft &
  Readonly<{ correctsRevision: number | null }>

/** 公開雇用の全revisionを同じ属性・日付契約で復元する。 */
export class CompanyEmploymentResourceHistory {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async read(
    resource: Readonly<{ organizationId: string }> &
      (Readonly<{ id: string }> | Readonly<{ ids: readonly string[] }>),
  ): Promise<ReadonlyArray<CompanyEmploymentResourceHistoryEntry> | Error> {
    const rows = await new ReadCompanyResourceRevisions(this.c).listVersions({
      organizationId: resource.organizationId,
      type: "employment",
      ids: "id" in resource ? [resource.id] : resource.ids,
    })

    const parsed = z
      .array(
        z.object({
          id: z.string(),
          revision: z.number().int().positive(),
          state: z.enum(["active", "void"]),
          effectiveFrom: date,
          effectiveTo: date.nullable(),
          attributesJson: z.string(),
          correctsRevision: z.number().int().positive().nullable(),
        }),
      )
      .safeParse(rows)

    if (!parsed.success) {
      return parsed.error
    }

    const history: CompanyEmploymentResourceHistoryEntry[] = []

    for (const row of parsed.data) {
      const attributes = z.record(z.string(), z.json()).safeParse(JSON.parse(row.attributesJson))

      if (!attributes.success) {
        return attributes.error
      }

      const resourceProps: CompanyEmploymentResourceHistoryEntry = {
        organizationId: resource.organizationId,
        type: "employment",
        id: row.id,
        revision: row.revision,
        state: row.state,
        effectiveFrom: row.effectiveFrom,
        effectiveTo: row.effectiveTo,
        attributes: attributes.data,
        correctsRevision: row.correctsRevision,
      }

      history.push(resourceProps)
    }

    return history
  }
}
