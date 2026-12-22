import {
  type OrganizationUnitPeriod,
  OrganizationStructureValue,
} from "@open-base/core/company/organization/domain/values/organization-structure.value"
import { restoreWorkforceId } from "@open-base/core/company/kernel/lib/workforce-id"
import { companyId } from "@open-base/core/company/kernel/lib/company-id"
import { type ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"

export function projectOrganizationUnit(
  resource: ResourceRevisionValue,
): OrganizationUnitPeriod | null {
  if (resource.type !== "organization-unit") {
    return null
  }

  const organizationUnitId = resource.readText("organizationUnitId")
  const code = resource.readText("code")
  const officialName = resource.readText("officialName")
  const kind = resource.readText("kind")
  const parentOrganizationUnitId = resource.readNullableText("parentOrganizationUnitId")
  if (
    organizationUnitId === null ||
    code === null ||
    officialName === null ||
    kind === null ||
    !OrganizationStructureValue.organizationUnitKinds.includes(
      kind as (typeof OrganizationStructureValue.organizationUnitKinds)[number],
    ) ||
    parentOrganizationUnitId === undefined
  ) {
    return null
  }

  try {
    return Object.freeze({
      periodId: restoreWorkforceId("period", resource.id),
      revision: resource.revision,
      startsOn: resource.effectiveFrom,
      endsOn: resource.effectiveTo,
      isVoid: resource.state === "void",
      recordedByActionId: restoreWorkforceId("personnel_action", COMPANY_RESOURCE_ACTION_ID),
      recordedAt: 0,
      organizationUnitId: restoreWorkforceId("organization_unit", organizationUnitId),
      code,
      officialName,
      kind: kind as OrganizationUnitPeriod["kind"],
      parentOrganizationUnitId:
        parentOrganizationUnitId === null
          ? null
          : restoreWorkforceId("organization_unit", parentOrganizationUnitId),
    })
  } catch {
    return null
  }
}

/**
 * 公開履歴から組み立てた組織単位の期間は人事の発令を持たない。記録した操作の欄には、
 * どの発令とも重ならない決まった UUID を入れる。
 */
const COMPANY_RESOURCE_ACTION_ID = companyId.generateCompanyId(
  "personnel-action",
  "company-resource",
)
