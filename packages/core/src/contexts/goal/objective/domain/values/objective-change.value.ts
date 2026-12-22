import { z } from "zod"
import { objectiveFieldsRules } from "@open-base/core/goal/objective/lib/objective-fields-rules"

export type ObjectiveReference = z.infer<typeof ObjectiveChangeValue.objectiveReferenceSchema>

export type ObjectiveVisibility = z.infer<typeof ObjectiveChangeValue.objectiveVisibilitySchema>

type Props = Readonly<{
  id: string
  expected_revision: number
  level: "organization" | "company"
  title: string
  description: string
  organization_id: string
  owner_id: string
  starts_on: string
  ends_on: string
  parent: { id: string; revision: number } | null
  visibility: { organization: boolean; viewer_ids: string[] }
  action: "register" | "amend" | "close" | "cancel"
  reason?: string | undefined
}>

export class ObjectiveChangeValue {
  readonly id
  readonly expected_revision
  readonly level
  readonly title
  readonly description
  readonly organization_id
  readonly owner_id
  readonly starts_on
  readonly ends_on
  readonly parent
  readonly visibility
  readonly action
  declare readonly reason?: Props["reason"]

  constructor(props: Props) {
    const value = ObjectiveChangeValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.level = value.level
    this.title = value.title
    this.description = value.description
    this.organization_id = value.organization_id
    this.owner_id = value.owner_id
    this.starts_on = value.starts_on
    this.ends_on = value.ends_on
    this.parent = value.parent
    this.visibility = value.visibility
    this.action = value.action

    if (value.reason !== undefined) {
      this.reason = value.reason
    }

    Object.freeze(this)
  }

  /** 参照する目標の版。最新の版が有効で、参照する人が閲覧できることを保存と同じバッチで確かめる。 */
  static readonly objectiveReferenceSchema = z.strictObject({
    id: objectiveFieldsRules.id,
    revision: objectiveFieldsRules.revision,
  })

  /**
   * 閲覧の範囲。作成者と責任者は常に閲覧できる。`viewer_ids` は明示した閲覧者の従業員、`organization` は担当の組織を
   * 主務とする従業員にも見せるか。既定はどちらも無い、最も狭い範囲。
   */
  static readonly objectiveVisibilitySchema = z.strictObject({
    organization: z.boolean(),
    viewer_ids: z
      .array(objectiveFieldsRules.id)
      .max(objectiveFieldsRules.MAX_OBJECTIVE_VIEWERS)
      .refine(objectiveFieldsRules.unique, "duplicate viewer"),
  })

  static readonly objectiveFieldsSchema = z.strictObject({
    id: objectiveFieldsRules.id,
    expected_revision: objectiveFieldsRules.expectedRevision,
    /** 会社の目標か組織の目標か。登録した後は変えない。 */
    level: z.enum(["company", "organization"]),
    title: z.string().trim().min(1).max(200),
    description: z.string().trim().max(3000),
    /** 担当の組織。 */
    organization_id: objectiveFieldsRules.id,
    /** 責任者の従業員。 */
    owner_id: objectiveFieldsRules.id,
    starts_on: objectiveFieldsRules.date,
    ends_on: objectiveFieldsRules.date,
    /** 上位の目標。組織の目標だけが持てる。 */
    parent: ObjectiveChangeValue.objectiveReferenceSchema.nullable(),
    visibility: ObjectiveChangeValue.objectiveVisibilitySchema.default({
      organization: false,
      viewer_ids: [],
    }),
    action: z.enum(["register", "amend", "close", "cancel"]),
    reason: objectiveFieldsRules.reason,
  })

  /** 期間は始まりの日から終わりの日まで。会社の目標は上位の目標を持たず、目標は自分を上位にできない。 */
  static readonly isWellFormedObjective = (
    value: z.infer<typeof ObjectiveChangeValue.objectiveFieldsSchema>,
  ) =>
    value.starts_on <= value.ends_on &&
    (value.level === "organization" || value.parent === null) &&
    value.parent?.id !== value.id

  /** 会社か組織の目標の一つの版。登録、変更、閉じる、取り消すを `action` で区別する。 */
  static readonly schema = ObjectiveChangeValue.objectiveFieldsSchema.refine(
    ObjectiveChangeValue.isWellFormedObjective,
    "invalid objective",
  )
}
