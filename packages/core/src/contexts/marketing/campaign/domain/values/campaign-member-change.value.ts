import { sameJson } from "@open-base/core/lib/utils"
import { z } from "zod"

type Props = Readonly<{
  campaign_id: string
  type: "lead" | "person"
  id: string
  expected_revision: number
  status: "pending" | "working" | "done"
  responded_on: string | null
  assignee_employee_id: string | null
}>

const schema = z.strictObject({
  campaign_id: z.uuid().lowercase(),
  type: z.enum(["lead", "person"]),
  id: z.uuid().lowercase(),
  expected_revision: z.number().int().min(0).max(2147483646),
  status: z.enum(["pending", "working", "done"]),
  responded_on: z.iso.date().nullable(),
  /** 会社の従業員のIDの形に合わせる。UUIDとは限らない。 */
  assignee_employee_id: z
    .string()
    .regex(/^\S{1,128}$/)
    .nullable(),
})

/**
 * 名簿の一人の全ての項目。相手はリード（lead）か社外の人物（person）で、キャンペーンと相手の組で決まる。状態は、まだ
 * （pending）、当たっている途中（working）、済み（done）。反応があった日は、反応があった相手だけが持つ。
 */
export class CampaignMemberChangeValue {
  readonly campaign_id
  readonly type
  readonly id
  readonly expected_revision
  readonly status
  readonly responded_on
  readonly assignee_employee_id

  constructor(props: Props) {
    const value = schema.parse(props)

    this.campaign_id = value.campaign_id
    this.type = value.type
    this.id = value.id
    this.expected_revision = value.expected_revision
    this.status = value.status
    this.responded_on = value.responded_on
    this.assignee_employee_id = value.assignee_employee_id
    Object.freeze(this)
  }

  /** 保存した後の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: CampaignMemberChangeValue) {
    return sameJson(this, other)
  }

  /** 今の担当と違う人を指すか。指すときだけ、担当の在籍を確かめる。 */
  changesAssignee(previous: CampaignMemberChangeValue) {
    return (
      this.assignee_employee_id !== null &&
      this.assignee_employee_id !== previous.assignee_employee_id
    )
  }
}
