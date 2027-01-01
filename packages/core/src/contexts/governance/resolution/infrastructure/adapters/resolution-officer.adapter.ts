import { UnavailableError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadCompanyOfficers } from "@open-base/core/company/officer/interface/queries/read-company-officers"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import type { ResolutionReferencesValue } from "@open-base/core/governance/resolution/domain/values/resolution-references.value"

export class ResolutionOfficerAdapter {
  constructor(private readonly c: Context) {}
  /** 名簿の同じ時点から監査役会の出席者と総数を固定する。欠席した人の識別子は渡さない。 */
  async freezeAuditBoard(references: ResolutionReferencesValue, on: string) {
    const terms = await new ReadCompanyOfficers(this.c).execute({
      organizationId: CompanyOrganizationIdValue.DEFAULT,
      kinds: ["auditor"],
      effectiveOn: CalendarDateValue.restore(on),
    })

    if (terms instanceof Error) {
      return new UnavailableError("company_officer_unavailable", undefined, { cause: terms })
    }

    const officers = references.freezeOfficers(terms, new Map())

    if (officers instanceof Error) {
      return officers
    }

    return {
      officers,
      audit_board_size: new Set([...terms.values()].map((term) => term.person_id)).size,
    }
  }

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
