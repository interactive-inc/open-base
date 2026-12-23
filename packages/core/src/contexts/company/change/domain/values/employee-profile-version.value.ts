import { CompanyValidationError } from "@open-base/core/company/kernel/domain/errors"
import { z } from "zod"

type Props = Readonly<{
  employeeId: string
  organizationRevision: number
  personRevision: number
  effectiveOn: string
}>

/** 利用者が閲覧した人物の版。この版に対する変更だけを受け付け、後から変わっていれば競合にする。 */
export class EmployeeProfileVersionValue {
  private static readonly schema = z.strictObject({
    employeeId: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/),
    organizationRevision: z
      .number()
      .int()
      .nonnegative()
      .max(Number.MAX_SAFE_INTEGER - 1),
    personRevision: z
      .number()
      .int()
      .positive()
      .max(Number.MAX_SAFE_INTEGER - 1),
    effectiveOn: z.string().date(),
  })

  readonly employeeId
  readonly organizationRevision
  readonly personRevision
  readonly effectiveOn

  private constructor(props: Props) {
    this.employeeId = props.employeeId
    this.organizationRevision = props.organizationRevision
    this.personRevision = props.personRevision
    this.effectiveOn = props.effectiveOn
    Object.freeze(this)
  }

  static create(props: Props) {
    const version = EmployeeProfileVersionValue.schema.safeParse(props)

    return version.success
      ? new EmployeeProfileVersionValue(version.data)
      : new CompanyValidationError("人物情報の変更内容が不正です", "invalid_employee_profile")
  }

  /** 同じ人物の同じ版か。閲覧した日は、会社版と人物の版が同じなら比べない。 */
  isSameVersion(other: Omit<Props, "effectiveOn">) {
    return (
      this.employeeId === other.employeeId &&
      this.organizationRevision === other.organizationRevision &&
      this.personRevision === other.personRevision
    )
  }
}
