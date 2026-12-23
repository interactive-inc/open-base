import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type {
  CompanyOfficerEndReason,
  CompanyOfficerKind,
} from "@open-base/core/company/kernel/lib/company-officer-attributes"
import type { ResourceRevisionInput } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import type { CompanyPermissionKey } from "@open-base/core/company/workforce/lib/company-permission-key"

type OfficerAttributes = {
  kind: CompanyOfficerKind
  holderType: "person" | "corporation"
  personId: string | null
  employeeId: string | null
  corporateName: string | null
  corporateNumber: string | null
  outside: boolean
  appointedOn: string
  appointmentResolutionId: string | null
  scheduledEndOn: string | null
  endedOn: string | null
  endReason: CompanyOfficerEndReason | null
  endResolutionId: string | null
}

export const officerOrganizationId = "01900060-0000-7000-8000-e53d7d4223a9"

/** 社外取締役として就任した人物の、退任していない任期の版。 */
export function officerResource(
  overrides: Partial<Omit<ResourceRevisionInput, "attributes">> & {
    attributes?: Partial<OfficerAttributes>
  } = {},
): ResourceRevisionInput {
  const { attributes, ...resource } = overrides
  return {
    organizationId: officerOrganizationId,
    type: "officer",
    id: "officer:director-1",
    revision: 1,
    state: "active",
    effectiveFrom: CalendarDateValue.restore("2026-06-26"),
    effectiveTo: null,
    ...resource,
    attributes: {
      kind: "director",
      holderType: "person",
      personId: "person:outside-1",
      employeeId: null,
      corporateName: null,
      corporateNumber: null,
      outside: true,
      appointedOn: "2026-06-26",
      appointmentResolutionId: "resolution:agm-2026",
      scheduledEndOn: "2028-06-30",
      endedOn: null,
      endReason: null,
      endResolutionId: null,
      ...attributes,
    },
  }
}

export function officerActor(permissions: ReadonlyArray<CompanyPermissionKey> = ["officer:write"]) {
  return CompanyActorValue.restore({
    accountId: "c0975461-26d2-43a1-86d2-124bd000d9c9",
    employeeId: null,
    organizationIds: [officerOrganizationId],
    capabilities: ["company:read"],
    permissions,
  })
}
