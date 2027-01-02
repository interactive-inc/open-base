import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { requireWhistleblowingHandler } from "@/api/http/compliance/require-whistleblowing-handler"
import { readWhistleblowingSummarySettings } from "@/api/http/compliance/read-whistleblowing-summary-settings"
import { SuppressWhistleblowingSummaryService } from "@open-base/core/whistleblowing/whistleblowing/domain/services/suppress-whistleblowing-summary.service"
import { WhistleblowingSummaryAdapter } from "@open-base/core/whistleblowing/whistleblowing/infrastructure/adapters/whistleblowing-summary.adapter"

const suppressWhistleblowingSummaryService = new SuppressWhistleblowingSummaryService()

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
    const actor = await requireWhistleblowingHandler(c, "summary_read")
    const context = withRevisionAccess(c, actor)
    const settings = await readWhistleblowingSummarySettings(c, actor.handler.today)
    const whistleblowingSummaryAdapter = new WhistleblowingSummaryAdapter(context)
    const counts = await whistleblowingSummaryAdapter.count(
      {
        fromYear: query.from_year,
        toYear: query.to_year,
        startMonth: settings.startMonth,
      },
      actor.handler,
    )
    const periods = []
    for (let value = query.from_year; value <= query.to_year; value += 1) {
      periods.push({
        ...suppressWhistleblowingSummaryService.whistleblowingSummaryPeriod(
          value,
          settings.startMonth,
        ),
        ...suppressWhistleblowingSummaryService.suppressWhistleblowingSummary(
          counts.get(value) ?? empty,
          settings.minimum,
        ),
      })
    }
    return c.json({
      fiscal_year_start_month: settings.startMonth,
      minimum_count: settings.minimum,
      kinds: actor.handler.kinds,
      periods,
    })
  },
)
