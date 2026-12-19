import { OrganizationUnitReadAdapter } from "@open-base/core/company/organization/infrastructure/adapters/workforce/organization-unit-read.adapter"

export type OrganizationUnitsPort = Pick<
  OrganizationUnitReadAdapter,
  "readSnapshot" | "readRevision"
>

export function openOrganizationUnits(
  ...args: Parameters<typeof OrganizationUnitReadAdapter.fromContext>
): OrganizationUnitsPort {
  const target = OrganizationUnitReadAdapter.fromContext(...args)
  return Object.freeze({
    readRevision: target.readRevision.bind(target),
    readSnapshot: target.readSnapshot.bind(target),
  })
}
