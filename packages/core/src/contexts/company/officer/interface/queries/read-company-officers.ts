import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadCompanyResources } from "@open-base/core/company/revision/interface/queries/read-company-resources"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { CompanyOfficerKind } from "@open-base/core/company/kernel/lib/company-officer-attributes"
import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import {
  type OfficerTerm,
  OfficerTermValue,
} from "@open-base/core/company/officer/domain/values/officer-term.value"

/** ある日に在任する役員等の任期の版と、読んだ会社版。 */
export type CompanyOfficer = OfficerTerm & Readonly<{ organization_revision: number }>

type Props = Readonly<{
  organizationId: string
  officerIds?: ReadonlyArray<string>
  kinds?: ReadonlyArray<CompanyOfficerKind>
  effectiveOn: CalendarDate
}>

/**
 * 役員等の任期を、ある日に有効な版で同じ会社版から読む公開境界。従業員でない社外取締役や社外監査役、法人の会計監査人も
 * 返す。識別子を渡すとその任期だけを、渡さないとその日に在任する全員を返す。区分を渡すと区分で絞る。その日に在任しない
 * 任期と取り消した任期は返さない。会議の出席者と決議の省略の対象者の版を固定するために使い、氏名は読まない。
 * 再任の日には前の任期と後の任期の両方を返すので、同じ人物を数えるときは読んだ側が人物で重なりを除く。
 */
export class ReadCompanyOfficers {
  constructor(private readonly c: Context) {}
  async execute(props: Props): Promise<ReadonlyMap<string, CompanyOfficer> | Error> {
    const ids = props.officerIds === undefined ? undefined : [...new Set(props.officerIds)]

    if (ids !== undefined && ids.length === 0) {
      return new Map()
    }

    if (
      !ResourceRevisionValue.isIdentifier(props.organizationId) ||
      (ids !== undefined &&
        (ids.length > 100 || !ids.every((id) => ResourceRevisionValue.isIdentifier(id))))
    ) {
      return new Error("Invalid Company officer query")
    }

    const resources = new ReadCompanyResources(this.c)

    const result = await resources.findMany({
      organizationId: props.organizationId,
      types: ["officer"],
      ...(ids === undefined ? {} : { ids }),
      effectiveOn: props.effectiveOn,
    })

    if (!result.ok) {
      return result.cause instanceof Error ? result.cause : new Error("Company officer read failed")
    }

    const officers = new Map<string, CompanyOfficer>()

    for (const resource of result.resources) {
      if (!resource.contains(props.effectiveOn)) {
        continue
      }

      const term = OfficerTermValue.fromRecord(resource)

      if (term === null) {
        continue
      }

      if (props.kinds !== undefined && !props.kinds.includes(term.kind)) {
        continue
      }

      officers.set(term.officer_id, { ...term, organization_revision: result.organizationRevision })
    }

    return officers
  }
}
