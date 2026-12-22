import { z } from "zod"
import { resolutionFieldsRules } from "@open-base/core/governance/resolution/lib/resolution-fields-rules"

export type MeetingResolutionCommand = Props

export type StoredMeetingResolutionCommand = z.infer<
  typeof MeetingResolutionValue.storedMeetingResolutionSchema
>

type Props = Readonly<{
  agenda_item_id: string
  meeting_id: string
  expected_revision: number
  result: "withdrawn" | "adopted" | "rejected" | "reported"
  votes: { for: number; against: number; abstained: number } | null
  special_interest_attendee_ids: string[]
  summary: string | null
  reason: string
}>

export class MeetingResolutionValue {
  readonly agenda_item_id
  readonly meeting_id
  readonly expected_revision
  readonly result
  readonly votes
  readonly special_interest_attendee_ids
  readonly summary
  readonly reason

  constructor(props: Props) {
    const value = MeetingResolutionValue.schema.parse(props)

    this.agenda_item_id = value.agenda_item_id
    this.meeting_id = value.meeting_id
    this.expected_revision = value.expected_revision
    this.result = value.result
    this.votes = value.votes
    this.special_interest_attendee_ids = value.special_interest_attendee_ids
    this.summary = value.summary
    this.reason = value.reason
    Object.freeze(this)
  }

  /** 議題ごとの結果。可決、否決、取り下げ、報告。 */
  static readonly RESOLUTION_RESULTS = ["adopted", "rejected", "withdrawn", "reported"] as const

  private static readonly meetingResolutionFields = {
    /** 記録の識別子は議題の識別子。 */
    agenda_item_id: resolutionFieldsRules.id,
    meeting_id: resolutionFieldsRules.id,
    expected_revision: resolutionFieldsRules.revision,
    result: z.enum(MeetingResolutionValue.RESOLUTION_RESULTS),
    /** 賛成、反対、棄権の数。任意で、数え方は判定しない。 */
    votes: z
      .strictObject({
        for: z.number().int().min(0).max(1_000_000_000_000),
        against: z.number().int().min(0).max(1_000_000_000_000),
        abstained: z.number().int().min(0).max(1_000_000_000_000),
      })
      .nullable(),
    /** 決議について特別の利害関係を持つ取締役の出席者の識別子（施行規則101条3項5号）。 */
    special_interest_attendee_ids: resolutionFieldsRules.distinct(resolutionFieldsRules.id, 0, 50),
    /** 議事の経過の要領。 */
    summary: resolutionFieldsRules.text(5000).nullable(),
    reason: resolutionFieldsRules.text(1000),
  }

  /**
   * 議題ごとの決議の結果の版。記録の識別子は議題の識別子。可決、否決、取り下げ、報告を、任意の賛否の数とともに記録する。
   * 決議が有効か、定足数と賛成の数が足りるかは判定せず、決まったことだけを残す。
   */
  static readonly schema = z
    .strictObject(MeetingResolutionValue.meetingResolutionFields)
    .refine(
      (value) => value.votes === null || value.result === "adopted" || value.result === "rejected",
      "votes only for an adopted or rejected item",
    )

  /** 保存した決議の版。決議を記録したときの会議の版を固定する。 */
  static readonly storedMeetingResolutionSchema = z.strictObject({
    ...MeetingResolutionValue.meetingResolutionFields,
    meeting_revision: z.number().int().min(1),
  })
}
