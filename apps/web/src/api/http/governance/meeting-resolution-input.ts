import { z } from "zod"

const idSchema = z.uuid().lowercase()

const revisionSchema = z.number().int().min(0).max(2147483646)

const text = (max: number) => z.string().trim().min(1).max(max)

/**
 * 議題ごとの決議の結果の版。記録の識別子は議題の識別子。可決、否決、取り下げ、報告を、任意の賛否の数とともに記録する。
 * 決議が有効か、定足数と賛成の数が足りるかは判定せず、決まったことだけを残す。
 */
export const meetingResolutionInputSchema = z
  .strictObject({
    /** 記録の識別子は議題の識別子。 */
    agenda_item_id: idSchema,
    meeting_id: idSchema,
    expected_revision: revisionSchema,
    /** 議題ごとの結果。可決、否決、取り下げ、報告。 */
    result: z.enum(["adopted", "rejected", "withdrawn", "reported"]),
    /** 賛成、反対、棄権の数。任意で、数え方は判定しない。 */
    votes: z
      .strictObject({
        for: z.number().int().min(0).max(1_000_000_000_000),
        against: z.number().int().min(0).max(1_000_000_000_000),
        abstained: z.number().int().min(0).max(1_000_000_000_000),
      })
      .nullable(),
    /** 決議について特別の利害関係を持つ取締役の出席者の識別子（施行規則101条3項5号）。 */
    special_interest_attendee_ids: z
      .array(idSchema)
      .min(0)
      .max(50)
      .refine((values) => new Set(values).size === values.length, "duplicate"),
    /** 議事の経過の要領。 */
    summary: text(5000).nullable(),
    reason: text(1000),
  })
  .refine(
    (value) => value.votes === null || value.result === "adopted" || value.result === "rejected",
    "votes only for an adopted or rejected item",
  )
