import { z } from "zod"
import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"

const schema = z
  .strictObject({
    organizationId: z.string().min(1).max(255),
    revision: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    type: z.enum(ResourceRevisionValue.types).nullable(),
    id: z.string().min(1).max(255).nullable(),
    resourceRevision: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).nullable(),
  })
  .refine(
    (value) =>
      (value.type === null) === (value.id === null) &&
      (value.type === null) === (value.resourceRevision === null),
  )
type Props = Readonly<z.infer<typeof schema>>

/** 会社全体の読了位置と、同じ会社版を取得している途中の位置を区別する。 */
export class CompanyChangeCursorValue {
  readonly organizationId
  readonly revision
  readonly type
  readonly id
  readonly resourceRevision
  private constructor(props: Props) {
    this.organizationId = props.organizationId
    this.revision = props.revision
    this.type = props.type
    this.id = props.id
    this.resourceRevision = props.resourceRevision
    Object.freeze(this)
  }

  static restore(
    encoded: string | undefined,
    organizationId: string,
  ): CompanyChangeCursorValue | Error {
    try {
      const parsed = schema.safeParse(
        encoded === undefined
          ? { organizationId, revision: 0, type: null, id: null, resourceRevision: null }
          : JSON.parse(encoded),
      )

      if (!parsed.success) {
        return parsed.error
      }

      if (parsed.data.organizationId !== organizationId) {
        return new Error("Company cursor organization mismatch")
      }

      return new CompanyChangeCursorValue(Object.freeze(parsed.data))
    } catch (cause) {
      return new Error("Invalid Company change cursor", { cause })
    }
  }
}
