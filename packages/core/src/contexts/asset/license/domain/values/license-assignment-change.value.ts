import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: 0 | 1
  license_id: string
  employee_id: string
  assigned_on: string
  revoked_on: string | null
  revocation_reference?: string
  reason?: string | undefined
}>

/** 利用者が送る従業員への割当の一つの版。版0から割り当て、版1から回収する。 */
export class LicenseAssignmentChangeValue {
  private static readonly date = z.iso
    .date()
    .refine((value) => value >= "1900-01-01", "date out of range")

  private static readonly schema = z
    .strictObject({
      id: z.uuid().lowercase(),
      expected_revision: z.union([z.literal(0), z.literal(1)]),
      license_id: z.uuid().lowercase(),
      employee_id: z.string().regex(/^\S{1,128}$/),
      assigned_on: LicenseAssignmentChangeValue.date,
      revoked_on: LicenseAssignmentChangeValue.date.nullable(),
      revocation_reference: z.string().trim().min(1).max(300).optional(),
      /** 理由。省ける。書いたときは版に残す。 */
      reason: z.string().trim().min(1).max(1000).optional(),
    })
    .refine((value) => !value.revocation_reference || value.revoked_on !== null)
    .refine(
      (value) => value.revoked_on === null || value.assigned_on <= value.revoked_on,
      "revoked before assigned",
    )

  readonly id
  readonly expected_revision
  readonly license_id
  readonly employee_id
  readonly assigned_on
  readonly revocation_reference?
  readonly revoked_on
  readonly reason?

  constructor(props: Props) {
    const change = LicenseAssignmentChangeValue.schema.parse(props)

    this.id = change.id
    this.expected_revision = change.expected_revision
    this.license_id = change.license_id
    this.employee_id = change.employee_id
    this.assigned_on = change.assigned_on
    this.revocation_reference = change.revocation_reference
    this.revoked_on = change.revoked_on
    this.reason = change.reason
    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 契約、従業員、割り当てた日が同じか。回収の版は、これらを変えられない。 */
  hasSameAssignment(other: LicenseAssignmentChangeValue) {
    return (
      this.id === other.id &&
      this.license_id === other.license_id &&
      this.employee_id === other.employee_id &&
      this.assigned_on === other.assigned_on
    )
  }
}
