import { z } from "zod"
import type { OrganizationProfileVersionValue } from "@open-base/core/company/organization/domain/values/organization-profile-version.value"

const schema = z
  .object({
    name: z.string().trim().min(1).max(2000),
    representativeName: z.string().trim().min(1).max(2000).nullable(),
    locale: z.string().nullable(),
    timeZone: z.string().nullable(),
    fiscalYearStartMonth: z.number().int().min(1).max(12).nullable(),
    address: z
      .strictObject({
        country: z.string().nullable(),
        postalCode: z.string().nullable(),
        region: z.string().nullable(),
        city: z.string().nullable(),
        lines: z.array(z.string()),
      })
      .nullable(),
    phone: z.string().nullable(),
    sourceJson: z.string(),
  })
  .readonly()
type Props = z.infer<typeof schema> & Readonly<{ version: OrganizationProfileVersionValue }>

/** 表示した会社情報と、その時点・版・移行前の情報を固定する。 */
export class OrganizationProfileValue {
  readonly name
  readonly representativeName
  readonly locale
  readonly timeZone
  readonly fiscalYearStartMonth
  readonly address
  readonly phone
  readonly version: OrganizationProfileVersionValue
  readonly sourceJson
  private constructor(props: Props) {
    this.name = props.name
    this.representativeName = props.representativeName
    this.locale = props.locale
    this.timeZone = props.timeZone
    this.fiscalYearStartMonth = props.fiscalYearStartMonth
    this.address = props.address
    this.phone = props.phone
    this.version = props.version
    this.sourceJson = props.sourceJson
    Object.freeze(this)
  }
  static create(props: Props): OrganizationProfileValue | Error {
    const parsed = schema.safeParse(props)

    return parsed.success
      ? new OrganizationProfileValue({ ...parsed.data, version: props.version })
      : parsed.error
  }
}
