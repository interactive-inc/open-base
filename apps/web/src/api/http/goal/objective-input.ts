import { z } from "zod"
import { ObjectiveChangeValue } from "@open-base/core/goal/objective/domain/values/objective-change.value"

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

const id = z.uuid().lowercase()

const revision = z.number().int().min(1).max(2147483647)

const expectedRevision = z.number().int().min(0).max(2147483646)

/** 変えた理由。目標と指標は危険度が低いので省ける。 */
const reason = z.string().trim().min(1).max(1000).optional()

/** 一つの目標に指定できる閲覧者の上限。 */
const MAX_OBJECTIVE_VIEWERS = 50

/** 会社か組織の目標の一つの版。登録、変更、閉じる、取り消すを `action` で区別する。 */
export const objectiveInputSchema = z
  .strictObject({
    id,
    expected_revision: expectedRevision,
    /** 会社の目標か組織の目標か。登録した後は変えない。 */
    level: z.enum(["company", "organization"]),
    title: z.string().trim().min(1).max(200),
    description: z.string().trim().max(3000),
    /** 担当の組織。 */
    organization_id: id,
    /** 責任者の従業員。 */
    owner_id: id,
    starts_on: date,
    ends_on: date,
    /** 上位の目標とその版。組織の目標だけが持てる。 */
    parent: z.strictObject({ id, revision: revision }).nullable(),
    /** 閲覧の範囲。省くと作成者と責任者だけが閲覧できる。 */
    visibility: z
      .strictObject({
        organization: z.boolean(),
        viewer_ids: z
          .array(id)
          .max(MAX_OBJECTIVE_VIEWERS)
          .refine((values) => new Set(values).size === values.length, "duplicate viewer"),
      })
      .default({ organization: false, viewer_ids: [] }),
    action: z.enum(["register", "amend", "close", "cancel"]),
    reason,
  })
  .refine(ObjectiveChangeValue.isWellFormed, "invalid objective")
