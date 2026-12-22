import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/http/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import {
  MAX_SCHEDULE_YEARS,
  ReadFixedAssetSchedule,
} from "@open-base/core/accounting/fixed-asset/interface/queries/read-fixed-asset-schedule"
import { fixedAssetMonthRules } from "@open-base/core/accounting/fixed-asset/lib/depreciation/fixed-asset-month-rules"

const params = z.strictObject({ asset: z.uuid().lowercase() })
const querySchema = z
  .strictObject({
    starts_on: z.iso.date().optional(),
    ends_on: z.iso.date().optional(),
    years: z.coerce.number().int().min(1).max(MAX_SCHEDULE_YEARS).default(10),
  })
  .refine((query) => (query.starts_on === undefined) === (query.ends_on === undefined))
  .refine(
    (query) =>
      query.starts_on === undefined ||
      fixedAssetMonthRules.fiscalYearRange({
        starts_on: query.starts_on,
        ends_on: query.ends_on ?? "",
      }) !== null,
    "invalid fiscal year",
  )

// @authorization permission - 在籍と固定資産の参照権限を検査し、記録した償却と記録した後の予定を返し、読んだ版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("fixed_asset:read")
    const context = withRevisionAccess(c, actor)
    const { asset: id } = c.req.valid("param")
    const query = c.req.valid("query")
    const readFixedAssetSchedule = new ReadFixedAssetSchedule(context)
    const result = await readFixedAssetSchedule.execute({
      id,
      query: {
        fiscalYear:
          query.starts_on && query.ends_on
            ? { starts_on: query.starts_on, ends_on: query.ends_on }
            : null,
        years: query.years,
      },
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    await actor.disclose("fixed_asset", [{ id, revision: result.revision }])
    return c.json(result)
  },
)
