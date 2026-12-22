import { z } from "zod"
import { organizationProfileVersionSchema } from "@open-base/core/company/organization/lib/organization-profile-version"

const schema = z
  .object({
    name: z.string().trim().min(1).max(2000),
    representativeName: z.string().trim().min(1).max(2000).nullable(),
    locale: z.string().nullable(),
    timeZone: z.string().nullable(),
    fiscalYearStartMonth: z.number().int().min(1).max(12).nullable(),
    version: organizationProfileVersionSchema,
    sourceJson: z.string(),
  })
  .readonly()
type Props = z.infer<typeof schema>

/** 表示した会社情報と、その時点・版・移行前の情報を固定する。 */
export class OrganizationProfileValue {
  readonly name
  readonly representativeName
  readonly locale
  readonly timeZone
  readonly fiscalYearStartMonth
  readonly version
  readonly sourceJson
  private constructor(props: Props) {
    this.name = props.name
    this.representativeName = props.representativeName
    this.locale = props.locale
    this.timeZone = props.timeZone
    this.fiscalYearStartMonth = props.fiscalYearStartMonth
    this.version = props.version
    this.sourceJson = props.sourceJson
    Object.freeze(this)
  }
  static create(value: unknown): OrganizationProfileValue | Error {
    const parsed = schema.safeParse(value)

    return parsed.success ? new OrganizationProfileValue(parsed.data) : parsed.error
  }
}
