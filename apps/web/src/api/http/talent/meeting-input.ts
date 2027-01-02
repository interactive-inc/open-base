import { MeetingChangeValue } from "@open-base/core/people/meeting/domain/values/meeting-change.value"
import { z } from "zod"

const label = z.string().trim().min(1).max(200)

/** 面談を変える依頼。 */
export const meetingInputSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().nonnegative().max(2147483646),
    /** 理由。省ける。書いたときは版に残す。 */
    reason: z.string().trim().min(1).max(500).optional(),
    name: label,
    partner_id: z.string().regex(/^\S{1,128}$/),
    action: z.enum(["schedule", "reschedule", "record", "amend", "cancel"]),
    starts_at: z.iso.datetime({ precision: 3 }),
    ends_at: z.iso.datetime({ precision: 3 }),
    notes: z.string().trim().min(1).max(5000).nullable(),
    follow_up: z.iso.date().nullable(),
  })
  .refine(
    (c) =>
      c.starts_at < c.ends_at &&
      (["record", "amend"].includes(c.action) ? !!c.notes : !c.notes && !c.follow_up),
  )
  .refine(MeetingChangeValue.acceptsText, "individual_number_detected")
