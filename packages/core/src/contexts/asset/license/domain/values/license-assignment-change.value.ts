import { licenseAssignmentChange } from "@open-base/core/asset/license/lib/license-constraints"

type Props = Readonly<{
  id: string
  expected_revision: 0 | 1
  license_id: string
  employee_id: string
  assigned_on: string
  revoked_on: string | null
  reason?: string | undefined
}>

export class LicenseAssignmentChangeValue {
  readonly id
  readonly expected_revision
  readonly license_id
  readonly employee_id
  readonly assigned_on
  readonly revoked_on
  readonly reason?

  constructor(props: Props) {
    const change = licenseAssignmentChange.parse(props)

    this.id = change.id
    this.expected_revision = change.expected_revision
    this.license_id = change.license_id
    this.employee_id = change.employee_id
    this.assigned_on = change.assigned_on
    this.revoked_on = change.revoked_on
    this.reason = change.reason
    Object.freeze(this)
  }
}
