import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { readFixedAssetJournal } from "@/api/http/accounting/read-fixed-asset-journal"
import { ReadJournalDateClosure } from "@open-base/core/accounting/journal/interface/queries/read-journal-date-closure"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { fixedAssetRunInputSchema } from "@/api/http/accounting/fixed-asset-run-input"
import { FixedAssetMonthValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-month.value"
import { RecordFixedAssetRun } from "@open-base/core/accounting/fixed-asset/application/record-fixed-asset-run"
import { FixedAssetRepository } from "@open-base/core/accounting/fixed-asset/infrastructure/repositories/fixed-asset.repository"
import { FixedAssetRunRepository } from "@open-base/core/accounting/fixed-asset/infrastructure/repositories/fixed-asset-run.repository"

const querySchema = catalogQuerySchema.safeExtend({
  through_month: z
    .string()
    .regex(/^(19|2\d)\d{2}-(0[1-9]|1[0-2])$/)
    .optional(),
  fiscal_year_starts_on: z.iso.date().optional(),
})

// @authorization permission - 在籍と固定資産の参照権限を検査し、読んだ償却の記録の版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("fixed_asset:read")
    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const fixedAssetRunRepository = new FixedAssetRunRepository(context)
    const data = await fixedAssetRunRepository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍、固定資産の償却の権限、仕訳の参照権限を検査し、締めた期間を拒み、期間の締めと特例の上限を同じバッチで照合し、仕訳の下書きを同じバッチで作る
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", fixedAssetRunInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("fixed_asset:depreciate", "fixed_asset:read")
    requireReadableFeature(c, actor, {
      key: "journal",
      message: "journal_reference_forbidden",
    })
    const context = withRevisionAccess(c, actor)
    const closure = await new ReadJournalDateClosure(context).execute({
      date: new FixedAssetMonthValue({ value: command.through_month }).lastDay,
    })
    const fixedAssetRunRepository = new FixedAssetRunRepository(context)
    const fixedAssetRepository = new FixedAssetRepository(context)
    const recordFixedAssetRun = new RecordFixedAssetRun(context, {
      fixedAssetRunRepository,
      fixedAssetRepository,
    })
    const result = await recordFixedAssetRun.execute({
      ...command,
      key: key.data,
      isPeriodClosed: closure.closed_periods.length > 0,
      journal: readFixedAssetJournal(c),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
