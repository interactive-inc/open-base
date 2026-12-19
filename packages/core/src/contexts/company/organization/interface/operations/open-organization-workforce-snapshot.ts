import { OrganizationWorkforceSnapshotAdapter } from "@open-base/core/company/organization/infrastructure/adapters/workforce/organization-workforce-snapshot.adapter"

export type OrganizationWorkforceSnapshotPort = Pick<
  OrganizationWorkforceSnapshotAdapter,
  "readAllSnapshot"
>

export function openOrganizationWorkforceSnapshot(
  ...args: ConstructorParameters<typeof OrganizationWorkforceSnapshotAdapter>
): OrganizationWorkforceSnapshotPort {
  const target = new OrganizationWorkforceSnapshotAdapter(...args)
  return Object.freeze({
    readAllSnapshot: target.readAllSnapshot.bind(target),
  })
}
