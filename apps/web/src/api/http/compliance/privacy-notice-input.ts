import { z } from "zod"

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

const text = (max: number) => z.string().trim().min(1).max(max)

/** 保有個人データの公表事項の一つの版。 */
export const privacyNoticeInputSchema = z.strictObject({
  id,
  expected_revision: revision,
  title: text(200),
  body: text(20000),
  published_on: date.nullable(),
  reason: text(3000),
})
