import { bankAccountInputSchema } from "@/api/http/external/bank-account-input"
import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { RecordBankAccount } from "@open-base/core/external/bank-account/application/record-bank-account"
import { BankAccountRepository } from "@open-base/core/external/bank-account/infrastructure/repositories/bank-account.repository"
import { IsKnownCounterparty } from "@open-base/core/external/counterparty/interface/queries/read-known-counterparty"

const querySchema = catalogQuerySchema.safeExtend({
  counterparty_id: z.uuid().lowercase().optional(),
  status: z.enum(["active", "closed"]).optional(),
})

// @authorization permission - 在籍と口座の参照権限を検査し、読んだ口座の識別子と版だけを監査に残し、番号、名義、検索語は残さない
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("bank_account:read")
    const query = c.req.valid("query")
    const bankAccountRepository = new BankAccountRepository(withRevisionAccess(c, actor))
    const data = await bankAccountRepository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と口座の変更権限と参照権限を検査し、最初の版では取引先の機能と参照権限を検査して、取引先が記録されていることを確かめる
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", bankAccountInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("bank_account:write", "bank_account:read")
    // 取引先は最初の版から変えないので、取引先を読む権限は最初の版だけに求める。
    if (command.expected_revision === 0) {
      requireReadableFeature(c, actor, {
        key: "counterparty",
        message: "counterparty_reference_forbidden",
      })
    }
    const context = withRevisionAccess(c, actor)
    const bankAccountRepository = new BankAccountRepository(context)
    const recordBankAccount = new RecordBankAccount(context, { bankAccountRepository })
    const result = await recordBankAccount.execute({
      ...command,
      key: key.data,
      today: c.var.businessDateOf(actor.now.toISOString()),
      isCounterpartyKnown:
        command.expected_revision === 0 &&
        (await new IsKnownCounterparty(context).execute({ id: command.counterparty_id })),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
