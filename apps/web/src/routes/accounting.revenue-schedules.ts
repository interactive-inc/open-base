import { requireSingleRevenueJournal } from "@/api/http/accounting/require-single-revenue-journal"
import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { isFeatureReadable } from "@/api/http/features/is-feature-readable"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { revenueScheduleInputSchema } from "@/api/http/accounting/revenue-schedule-input"
import { isSaleBasisUsable } from "@/api/http/accounting/is-sale-basis-usable"
import { readSameSales } from "@/api/http/accounting/read-same-sales"
import { IsCustomerVersionCurrent } from "@open-base/core/party/counterparty/interface/queries/is-customer-version-current"
import { RecordRevenueSchedule } from "@open-base/core/billing/revenue/application/record-revenue-schedule"
import { RevenueScheduleRepository } from "@open-base/core/billing/revenue/infrastructure/repositories/revenue-schedule.repository"

const accountCode = z.string().regex(/^[0-9A-Za-z][0-9A-Za-z_.-]{0,19}$/)
const journalAccounts = z
  .strictObject({ offset: accountCode, revenue: accountCode })
  .refine((value) => value.offset !== value.revenue)
const month = z.string().regex(/^(19|2\d)\d{2}-(0[1-9]|1[0-2])$/)

const querySchema = catalogQuerySchema
  .safeExtend({
    counterparty_id: z.uuid().lowercase().optional(),
    basis_id: z.uuid().lowercase().optional(),
    from: month.optional(),
    to: month.optional(),
    status: z.enum(["planned", "recorded"]).optional(),
  })
  .refine((query) => !query.from || !query.to || query.from <= query.to)

// @authorization permission - 在籍と売上の計上の参照権限を検査し、相手、元の記録、月と状態で絞り、読んだ識別子と版だけを監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("revenue:read")
    const query = c.req.valid("query")
    const revenueScheduleRepository = new RevenueScheduleRepository(withRevisionAccess(c, actor))
    const data = await revenueScheduleRepository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と売上の計上の変更権限を検査し、予定を立てる版と直す版では取引先の機能と参照権限を、自動起票には仕訳の参照・変更権限を、元の記録を指す最初の版では受注、案件、契約の機能と参照権限を検査して、相手の名前と版が最新で、元の記録が同じ相手のものかを保存の前に確かめる
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", revenueScheduleInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("revenue:write", "revenue:read")
    // 計上済みにする版と予定に戻す版は、相手を変えない。
    const namesCounterparty = command.change.type === "planned" || command.change.type === "revised"
    if (namesCounterparty) {
      requireReadableFeature(c, actor, {
        key: "counterparty",
        message: "counterparty_reference_forbidden",
      })
    }
    // 元の記録は最初の版から変えないので、元の記録を読む権限は最初の版だけに求める。
    const basis = command.expected_revision === 0 ? command.basis : null
    if (basis) {
      requireReadableFeature(c, actor, {
        key: basis.type,
        message: "revenue_schedule_basis_forbidden",
      })
    }
    const setting = c.env.REVENUE_JOURNAL_ACCOUNTS?.trim()
    let journal: { offset: string; revenue: string } | "reopen" | null =
      command.change.type === "reopened" &&
      isFeatureReadable(c, actor, "journal") &&
      actor.permissionKeys.has("journal:write")
        ? "reopen"
        : null
    if (
      setting &&
      (command.change.type === "recorded" ||
        (command.change.type === "planned" &&
          command.lines.some((line) => line.status === "recorded")))
    ) {
      requireReadableFeature(c, actor, { key: "journal", message: "revenue_journal_forbidden" })
      if (!actor.permissionKeys.has("journal:write")) {
        throw new HTTPException(403, { message: "revenue_journal_forbidden" })
      }
      requireSingleRevenueJournal(c.env)
      const pairs = setting.split(",").map((pair) => pair.split("=").map((value) => value.trim()))
      const parsed = journalAccounts.safeParse(Object.fromEntries(pairs))
      if (!parsed.success || pairs.length !== 2 || pairs.some((pair) => pair.length !== 2)) {
        throw new HTTPException(503, { message: "revenue_journal_unavailable" })
      }
      journal = parsed.data
    }
    const context = withRevisionAccess(c, {
      ...actor,
      today: c.var.businessDateOf(actor.now.toISOString()),
    })
    const revenueScheduleRepository = new RevenueScheduleRepository(context)
    const recordRevenueSchedule = new RecordRevenueSchedule(context, { revenueScheduleRepository })
    const result = await recordRevenueSchedule.execute({
      ...command,
      journal,
      key: key.data,
      today: c.var.businessDateOf(actor.now.toISOString()),
      isCounterpartyCurrent:
        namesCounterparty &&
        (await new IsCustomerVersionCurrent(context).execute(command.counterparty)),
      isBasisUsable:
        basis === null ||
        (await isSaleBasisUsable(context, { basis, counterpartyId: command.counterparty.id })),
      sameSales:
        command.basis === null ? [] : await readSameSales(context, { basis: command.basis }),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
