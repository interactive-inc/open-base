import { z } from "zod"
import { objectiveFieldsRules } from "@open-base/core/goal/objective/lib/objective-fields-rules"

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

const schema = z
  .strictObject({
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
    /** 上位の目標とその版。組織の目標だけが持てる。 */
    parent: z
      .strictObject({ id: objectiveFieldsRules.id, revision: objectiveFieldsRules.revision })
      .nullable(),
    /** 閲覧の範囲。省くと作成者と責任者だけが閲覧できる。 */
    visibility: z
      .strictObject({
        organization: z.boolean(),
        viewer_ids: z
          .array(objectiveFieldsRules.id)
          .max(objectiveFieldsRules.MAX_OBJECTIVE_VIEWERS)
          .refine(objectiveFieldsRules.unique, "duplicate viewer"),
      })
      .default({ organization: false, viewer_ids: [] }),
    action: z.enum(["register", "amend", "close", "cancel"]),
    reason: objectiveFieldsRules.reason,
  })
  .refine(objectiveFieldsRules.isWellFormedObjective, "invalid objective")

/**
 * 会社か組織の目標の一つの版。登録、変更、閉じる、取り消すを `action` で区別する。作成者と責任者は常に閲覧でき、
 * 閲覧の範囲（visibility）は明示した閲覧者の従業員と、担当の組織を主務とする従業員にも見せるかを持つ。
 */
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
    const value = schema.parse(props)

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
}
