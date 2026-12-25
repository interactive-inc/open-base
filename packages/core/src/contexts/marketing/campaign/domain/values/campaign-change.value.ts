import { sameJson } from "@open-base/core/lib/utils"
import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  channel: "call" | "email" | "fax" | "post" | "event" | "web" | "other"
  status: "planned" | "active" | "finished" | "cancelled"
  starts_on: string | null
  ends_on: string | null
  parent_id: string | null
  owner_employee_id: string | null
  note: string | null
  reason?: string | undefined
}>

/** キャンペーン一件の文字数の上限。一覧は100件をそのまま返すので、大きな一件が皆の一覧を開けなくすることを防ぐ。 */
const MAX_LENGTH = 20_000

const id = z.uuid().lowercase()
const text = z.string().trim().min(1)

const schema = z
  .strictObject({
    id,
    expected_revision: z.number().int().min(0).max(2147483646),
    name: text,
    channel: z.enum(["call", "email", "fax", "post", "event", "web", "other"]),
    status: z.enum(["planned", "active", "finished", "cancelled"]),
    starts_on: z.iso.date().nullable(),
    ends_on: z.iso.date().nullable(),
    parent_id: id.nullable(),
    owner_employee_id: z
      .string()
      .regex(/^\S{1,128}$/)
      .nullable(),
    note: text.nullable(),
    /** 理由。省ける。書いたときは版に残す。 */
    reason: text.optional(),
  })
  .refine((campaign) => CampaignChangeValue.isConsistent(campaign), "inconsistent campaign")
  .refine((campaign) => CampaignChangeValue.isReadableInList(campaign), "campaign too long")

/**
 * キャンペーンの一つの版。声を掛ける手段は、電話（call）、メール（email）、郵送とFAX（post）、催し（event）、
 * ウェブ（web）、その他（other）のどれか。状態は、予定（planned）、実施中（active）、終わった（finished）、
 * 取りやめた（cancelled）のどれか。
 */
export class CampaignChangeValue {
  readonly id
  readonly expected_revision
  readonly name
  readonly channel
  readonly status
  readonly starts_on
  readonly ends_on
  readonly parent_id
  readonly owner_employee_id
  readonly note
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.name = value.name
    this.channel = value.channel
    this.status = value.status
    this.starts_on = value.starts_on
    this.ends_on = value.ends_on
    this.parent_id = value.parent_id
    this.owner_employee_id = value.owner_employee_id
    this.note = value.note
    this.reason = value.reason
    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: CampaignChangeValue) {
    return sameJson(this, other)
  }

  /** 前の版と違う担当者を指すか。指す版だけで、担当者の在籍を確かめる。 */
  changesOwner(previous: CampaignChangeValue | null) {
    return this.owner_employee_id !== null && this.owner_employee_id !== previous?.owner_employee_id
  }

  /** 終わりの日が始まりの日より前でなく、自分を親にしていないか。 */
  static isConsistent(
    this: void,
    campaign: Pick<Props, "id" | "starts_on" | "ends_on" | "parent_id">,
  ) {
    return (
      (campaign.starts_on === null ||
        campaign.ends_on === null ||
        campaign.starts_on <= campaign.ends_on) &&
      campaign.parent_id !== campaign.id
    )
  }

  /** 一覧に並べて返せる長さか。項目ごとには限らず、全体の文字数で決める。 */
  static isReadableInList(this: void, campaign: object) {
    return JSON.stringify(campaign).length <= MAX_LENGTH
  }
}
