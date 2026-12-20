import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import {
  prepareWhistleblowingHandler,
  prepareWhistleblowingSummary,
} from "@/api/http/prepare-whistleblowing-actor"
import {
  suppressWhistleblowingSummary,
  whistleblowingSummaryPeriod,
} from "@open-base/core/compliance/whistleblowing/domain/policies/suppress-whistleblowing-summary.policy"
import { WhistleblowingSummaryAdapter } from "@open-base/core/compliance/whistleblowing/infrastructure/adapters/whistleblowing-summary.adapter"

const factory = createFactory<HonoEnv>()
const year = z.coerce.number().int().min(2000).max(2100)
const querySchema = z
  .strictObject({ from_year: year, to_year: year })
  .refine((query) => query.from_year <= query.to_year && query.to_year - query.from_year < 10)

const empty = { received: 0, inProgress: 0, closed: 0, corrected: 0 }

// @authorization owner - 受諾した担当者の指定を持つ在籍の人の本人だけに、受け持つ種類で外されていない通報を受け付けた年度ごとに受付、対応中、終了、是正の措置ありの件数だけを返し、下限より少ない件数と差から求まる件数を伏せ、中身、日、識別子を返さず、数えたことを通報の監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const query = c.req.valid("query")
    const handler = await prepareWhistleblowingHandler(c, "summary_read")
    const { minimum, startMonth } = await prepareWhistleblowingSummary(c, handler.today)
    const counts = await new WhistleblowingSummaryAdapter(handler).count({
      fromYear: query.from_year,
      toYear: query.to_year,
      startMonth,
    })
    const periods = []
    for (let value = query.from_year; value <= query.to_year; value += 1)
      periods.push({
        ...whistleblowingSummaryPeriod(value, startMonth),
        ...suppressWhistleblowingSummary(counts.get(value) ?? empty, minimum),
      })
    return c.json({
      fiscal_year_start_month: startMonth,
      minimum_count: minimum,
      kinds: handler.kinds,
      periods,
    })
  },
)
