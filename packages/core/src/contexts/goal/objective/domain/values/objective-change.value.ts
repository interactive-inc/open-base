import { z } from "zod"
import { sameJson } from "@open-base/core/lib/utils"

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

/**
 * 会社か組織の目標の一つの版。登録、変更、閉じる、取り消すを `action` で区別する。作成者と責任者は常に閲覧でき、
 * 閲覧の範囲（visibility）は明示した閲覧者の従業員と、担当の組織を主務とする従業員にも見せるかを持つ。
 */
export class ObjectiveChangeValue {
  /** 一つの目標に指定できる閲覧者の上限。 */
  private static readonly MAX_VIEWERS = 50

  private static readonly schema = z
    .strictObject({
      id: z.uuid().lowercase(),
      expected_revision: z.number().int().min(0).max(2147483646),
      /** 会社の目標か組織の目標か。登録した後は変えない。 */
      level: z.enum(["company", "organization"]),
      title: z.string().trim().min(1).max(200),
      description: z.string().trim().max(3000),
      /** 担当の組織。 */
      organization_id: z.uuid().lowercase(),
      /** 責任者の従業員。 */
      owner_id: z.uuid().lowercase(),
      starts_on: z.iso.date().refine((value) => value >= "1900-01-01", "date out of range"),
      ends_on: z.iso.date().refine((value) => value >= "1900-01-01", "date out of range"),
      /** 上位の目標とその版。組織の目標だけが持てる。 */
      parent: z
        .strictObject({
          id: z.uuid().lowercase(),
          revision: z.number().int().min(1).max(2147483647),
        })
        .nullable(),
      /** 閲覧の範囲。省くと作成者と責任者だけが閲覧できる。 */
      visibility: z
        .strictObject({
          organization: z.boolean(),
          viewer_ids: z
            .array(z.uuid().lowercase())
            .max(ObjectiveChangeValue.MAX_VIEWERS)
            .refine((values) => new Set(values).size === values.length, "duplicate viewer"),
        })
        .default({ organization: false, viewer_ids: [] }),
      action: z.enum(["register", "amend", "close", "cancel"]),
      /** 変えた理由。目標は危険度が低いので省ける。書いたときは版に残す。 */
      reason: z.string().trim().min(1).max(1000).optional(),
    })
    .refine(ObjectiveChangeValue.isWellFormed, "invalid objective")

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
  readonly reason?

  constructor(props: Props) {
    const change = ObjectiveChangeValue.schema.parse(props)

    this.id = change.id
    this.expected_revision = change.expected_revision
    this.level = change.level
    this.title = change.title
    this.description = change.description
    this.organization_id = change.organization_id
    this.owner_id = change.owner_id
    this.starts_on = change.starts_on
    this.ends_on = change.ends_on
    this.parent = change.parent
    this.visibility = change.visibility
    this.action = change.action
    this.reason = change.reason
    Object.freeze(this.parent)
    Object.freeze(this.visibility)
    Object.freeze(this)
  }

  /** 期間は始まりの日から終わりの日まで。会社の目標は上位の目標を持たず、目標は自分を上位にできない。 */
  static isWellFormed(
    this: void,
    props: Readonly<{
      id: string
      level: "company" | "organization"
      starts_on: string
      ends_on: string
      parent: { id: string } | null
    }>,
  ) {
    return (
      props.starts_on <= props.ends_on &&
      (props.level === "organization" || props.parent === null) &&
      props.parent?.id !== props.id
    )
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 前の版と違う組織を指すか。指す版だけで、組織が今日あることを確かめる。 */
  changesOrganization(previous: ObjectiveChangeValue | null) {
    return this.setsContent && previous?.organization_id !== this.organization_id
  }

  /** 前の版と違う責任者を指すか。指す版だけで、責任者の在籍を確かめる。 */
  changesOwner(previous: ObjectiveChangeValue | null) {
    return this.setsContent && previous?.owner_id !== this.owner_id
  }

  /** 前の版に居なかった閲覧者。加えた版だけで在籍を確かめ、退職した閲覧者が残る目標も変更できるようにする。 */
  addedViewers(previous: ObjectiveChangeValue | null) {
    return this.setsContent
      ? this.visibility.viewer_ids.filter((id) => !previous?.visibility.viewer_ids.includes(id))
      : []
  }

  /** 前の版と違う上位の目標か版を新しく指すか。指す版だけで、上位の目標を確かめる。 */
  changesParent(previous: ObjectiveChangeValue | null) {
    return (
      this.setsContent && this.parent !== null && !sameJson(this.parent, previous?.parent ?? null)
    )
  }

  /** 操作と理由のほかが同じか。閉じる版と取り消す版は、目標の内容を変えられない。 */
  hasSameContent(other: ObjectiveChangeValue) {
    return (
      this.id === other.id &&
      this.level === other.level &&
      this.title === other.title &&
      this.description === other.description &&
      this.organization_id === other.organization_id &&
      this.owner_id === other.owner_id &&
      this.starts_on === other.starts_on &&
      this.ends_on === other.ends_on &&
      sameJson(this.parent, other.parent) &&
      sameJson(this.visibility, other.visibility)
    )
  }

  /** 登録と変更だけが内容を決める。閉じる版と取り消す版は、前の版の内容を写す。 */
  private get setsContent() {
    return this.action === "register" || this.action === "amend"
  }
}
