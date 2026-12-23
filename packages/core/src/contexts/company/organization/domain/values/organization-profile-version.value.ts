import { z } from "zod"

const schema = z
  .object({
    organizationId: z.string().regex(/^\S{1,255}$/),
    organizationRevision: z
      .number()
      .int()
      .nonnegative()
      .max(Number.MAX_SAFE_INTEGER - 1),
    resourceId: z
      .string()
      .regex(/^\S{1,255}$/)
      .nullable(),
    resourceRevision: z
      .number()
      .int()
      .nonnegative()
      .max(Number.MAX_SAFE_INTEGER - 1),
    effectiveOn: z.string().date(),
    effectiveTo: z.string().date().nullable(),
    sourceFingerprint: z.string().regex(/^[0-9a-f]{64}$/),
  })
  .strict()
  .readonly()

type Props = z.infer<typeof schema>

/** 表示した会社情報がどの会社版と営業日のものかを表す。変更時に同じ版か確かめるために送り返す。 */
export class OrganizationProfileVersionValue {
  readonly organizationId: Props["organizationId"]
  readonly organizationRevision: Props["organizationRevision"]
  readonly resourceId: Props["resourceId"]
  readonly resourceRevision: Props["resourceRevision"]
  readonly effectiveOn: Props["effectiveOn"]
  readonly effectiveTo: Props["effectiveTo"]
  readonly sourceFingerprint: Props["sourceFingerprint"]

  private constructor(props: Props) {
    this.organizationId = props.organizationId
    this.organizationRevision = props.organizationRevision
    this.resourceId = props.resourceId
    this.resourceRevision = props.resourceRevision
    this.effectiveOn = props.effectiveOn
    this.effectiveTo = props.effectiveTo
    this.sourceFingerprint = props.sourceFingerprint
    Object.freeze(this)
  }

  static create(props: Props): OrganizationProfileVersionValue | Error {
    const parsed = schema.safeParse(props)

    return parsed.success ? new OrganizationProfileVersionValue(parsed.data) : parsed.error
  }
}
