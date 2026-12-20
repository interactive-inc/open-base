import { openCompanyResources } from "@open-base/core/company/revision/interface/operations/open-company-resources"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/definitions/calendar-date.definition"
import type { CompanyOfficerKind } from "@open-base/core/company/kernel/domain/definitions/company-officer-attributes.definition"
import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import {
  toOfficerTerm,
  type OfficerTerm,
} from "@open-base/core/company/officer/domain/values/officer-term.value"

/** ある日に在任する役員等の任期の版と、読んだ会社版。 */
export type CompanyOfficer = OfficerTerm & Readonly<{ organization_revision: number }>

/**
 * 役員等の任期を、ある日に有効な版で同じ会社版から読む公開境界。従業員でない社外取締役や社外監査役、法人の会計監査人も
 * 返す。識別子を渡すとその任期だけを、渡さないとその日に在任する全員を返す。区分を渡すと区分で絞る。その日に在任しない
 * 任期と取り消した任期は返さない。会議の出席者と決議の省略の対象者の版を固定するために使い、氏名は読まない。
 * `readCompanyOfficeHolders`（従業員の社内の役職）とは別の台帳で、合成側が必要に応じて両方を読む。
 */
export async function readCompanyOfficers(
  input: Readonly<{
    database: D1Database
    organizationId: string
    officerIds?: ReadonlyArray<string>
    kinds?: ReadonlyArray<CompanyOfficerKind>
    effectiveOn: CalendarDate
  }>,
): Promise<ReadonlyMap<string, CompanyOfficer> | Error> {
  const ids = input.officerIds === undefined ? undefined : [...new Set(input.officerIds)]
  if (ids !== undefined && ids.length === 0) return new Map()
  if (
    !ResourceRevisionValue.isIdentifier(input.organizationId) ||
    (ids !== undefined &&
      (ids.length > 100 || !ids.every((id) => ResourceRevisionValue.isIdentifier(id))))
  )
    return new Error("Invalid Company officer query")
  const result = await openCompanyResources({ database: input.database }).findMany({
    organizationId: input.organizationId,
    types: ["officer"],
    ...(ids === undefined ? {} : { ids }),
    effectiveOn: input.effectiveOn,
  })
  if (!result.ok)
    return result.cause instanceof Error ? result.cause : new Error("Company officer read failed")
  const officers = new Map<string, CompanyOfficer>()
  for (const resource of result.resources) {
    if (!resource.contains(input.effectiveOn)) continue
    const term = toOfficerTerm(resource)
    if (term === null) continue
    if (input.kinds !== undefined && !input.kinds.includes(term.kind)) continue
    officers.set(term.officer_id, { ...term, organization_revision: result.organizationRevision })
  }
  return officers
}
