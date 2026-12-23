import { UnavailableError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadCompanyOfficers } from "@open-base/core/company/officer/interface/queries/read-company-officers"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import type { ResolutionReferencesValue } from "@open-base/core/governance/resolution/domain/values/resolution-references.value"

export class ResolutionOfficerAdapter {
  constructor(private readonly c: Context) {}
  async freeze(references: ResolutionReferencesValue, on: string) {
    if (!references.officers.length) {
      return []
    }

    const effectiveOn = CalendarDateValue.restore(on)
    const organizationId = CompanyOrganizationIdValue.DEFAULT
    const directory = new ReadCompanyOfficers(this.c)

    const terms = await directory.execute({
      organizationId,
      officerIds: references.officers.map((officer) => officer.officer_id),
      effectiveOn,
    })

    if (terms instanceof Error) {
      return new UnavailableError("company_officer_unavailable", undefined, { cause: terms })
    }

    const failure = references.officerFailure(terms)

    if (failure) {
      return failure
    }

    const representatives = references.officers.some((officer) => officer.kind === "director")
      ? await directory.execute({ organizationId, kinds: ["representative-director"], effectiveOn })
      : new Map<string, never>()

    if (representatives instanceof Error) {
      return new UnavailableError("company_officer_unavailable", undefined, {
        cause: representatives,
      })
    }

    return references.freezeOfficers(terms, representatives)
  }
}
