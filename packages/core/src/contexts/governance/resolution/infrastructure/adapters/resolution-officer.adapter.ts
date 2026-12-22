import { UnavailableError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  ReadCompanyOfficers,
  type CompanyOfficer,
} from "@open-base/core/company/officer/interface/queries/read-company-officers"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"
import {
  ResolutionReferencesService,
  type OfficerReference,
} from "@open-base/core/governance/resolution/domain/services/resolution-references.service"

export class ResolutionOfficerAdapter {
  constructor(private readonly c: Context) {}
  async freeze(officers: readonly OfficerReference[], on: string) {
    if (!officers.length) {
      return []
    }

    const effectiveOn = CalendarDateValue.restore(on)
    const organizationId = COMPANY_DEFAULT_ORGANIZATION_ID
    const directory = new ReadCompanyOfficers(this.c)

    const terms = await directory.execute({
      organizationId,
      officerIds: officers.map((officer) => officer.officer_id),
      effectiveOn,
    })

    if (terms instanceof Error) {
      return new UnavailableError("company_officer_unavailable", undefined, { cause: terms })
    }

    const service = new ResolutionReferencesService()
    const failure = service.validateOfficerTerms(officers, terms)

    if (failure) {
      return failure
    }

    const representatives = officers.some((officer) => officer.kind === "director")
      ? await directory.execute({ organizationId, kinds: ["representative-director"], effectiveOn })
      : new Map<string, CompanyOfficer>()

    if (representatives instanceof Error) {
      return new UnavailableError("company_officer_unavailable", undefined, {
        cause: representatives,
      })
    }

    return service.freezeOfficers(officers, terms, representatives)
  }
}
