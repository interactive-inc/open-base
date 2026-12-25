import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { ReadBusinessDays } from "@open-base/core/company/calendar/interface/queries/read-business-days"

const querySchema = z
  .strictObject({ from: z.iso.date(), to: z.iso.date() })
  .refine((query) => query.from <= query.to, "from must not be after to")

// @authorization authenticated - 在籍する人なら権限なしに、期間のうち会社が開いている日を早い順に返す。暦の無い年が入れば断る
export const GET = factory.createHandlers(zValidator("query", querySchema), async (c) => {
  const data = await new ReadBusinessDays(c).execute(c.req.valid("query"))
  if (data instanceof ApplicationError) {
    throw toHttpException(data)
  }
  return c.json({ data })
})
