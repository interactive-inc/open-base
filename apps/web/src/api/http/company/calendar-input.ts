import { z } from "zod"
import { CompanyCalendarChangeValue } from "@open-base/core/company/calendar/domain/values/company-calendar-change.value"

/** 会社の一つの年の休業日の暦の、一つの版。 */
export const calendarInputSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    /** 西暦の年。最初の版から変えない。 */
    year: z.number().int().min(1).max(9999),
    /** 毎週閉じる曜日。0が日曜、6が土曜。 */
    closed_weekdays: z.array(z.number().int().min(0).max(6)),
    /** 曜日の決まりより先に見る日。`closed` は閉じる日、`open` は閉じる曜日でも開ける日。 */
    days: z.array(
      z.strictObject({
        date: z.iso.date(),
        kind: z.enum(["closed", "open"]),
        name: z.string().trim().min(1).max(200),
      }),
    ),
    /** 理由。省ける。書いたときは版に残す。 */
    reason: z.string().trim().min(1).max(1000).optional(),
  })
  .refine(
    CompanyCalendarChangeValue.isConsistent,
    "a weekday or a date is repeated, or a date is outside the year",
  )
