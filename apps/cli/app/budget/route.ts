import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { factory } from "@/factory"
import { UsageError } from "@/lib/errors"
import { api } from "@/lib/http/client"
import { readJsonObjectFile } from "@/lib/input/read-json-file"

const help = `base budget list [--id <uuid> --search <text> --history true --status draft|confirmed|cancelled --scope company|organization --organization_id <uuid> --month <yyyy-mm> --offset <n> --limit <n>]
base budget save --data <budget.json> --idempotency-key <uuid>   予算の下書き・確定・取消
base budget delete --id <uuid> --expected-revision <n>   一度も確定していない予算を全ての版ごと削除
base budget variance --budget_id <uuid> [--revision <n>]   確定した予算と締めた月の仕訳の実績との差

金額は円の整数で、明細は勘定科目と月ごとに一行です。確定は、一覧の approval_payload を申請し、
下書きを記録した人以外の承認を受けた申請番号で行います。予実には仕訳の参照権限が要ります。
理由は、一度も確定していない予算の下書きと取消では省けます。確定と補正の下書きには理由が要ります。`

const filters = [
  "id",
  "search",
  "history",
  "offset",
  "limit",
  "status",
  "scope",
  "organization_id",
  "month",
]

export default factory.createHandlers(
  zValidator(
    "json",
    z.strictObject({
      help: z.string().optional(),
      data: z.string().min(1).optional(),
      "idempotency-key": z.uuid().optional(),
      "expected-revision": z.coerce.number().int().positive().max(2147483647).optional(),
      id: z.uuid().optional(),
      search: z.string().min(1).max(200).optional(),
      history: z.enum(["true", "false"]).optional(),
      offset: z.coerce.number().int().min(0).optional(),
      limit: z.coerce.number().int().min(1).max(100).optional(),
      status: z.enum(["draft", "confirmed", "cancelled"]).optional(),
      scope: z.enum(["company", "organization"]).optional(),
      organization_id: z.uuid().optional(),
      month: z
        .string()
        .regex(/^(19|2\d)\d{2}-(0[1-9]|1[0-2])$/)
        .optional(),
      budget_id: z.uuid().optional(),
      revision: z.coerce.number().int().min(1).optional(),
    }),
  ),
  async (c) => {
    const {
      data,
      "idempotency-key": key,
      "expected-revision": expected,
      help: showHelp,
      ...query
    } = c.req.valid("json")
    const operation = c.req.param("operation")
    const names = Object.keys(query)
    const print = (value: unknown) => c.text(JSON.stringify(value, null, 2))
    if (showHelp || operation === undefined) {
      return c.text(help)
    }
    if (operation === "delete") {
      // 見ていた版を渡し、その間に変わっていればAPIが断る。
      const { id, ...rest } = query
      if (
        data ||
        key ||
        id === undefined ||
        expected === undefined ||
        Object.keys(rest).length > 0
      ) {
        throw new UsageError(help)
      }
      return print(
        await api(`/accounting/budgets/${encodeURIComponent(id)}`, {
          method: "DELETE",
          query: { expected_revision: expected },
        }),
      )
    }
    if (expected !== undefined) {
      throw new UsageError(help)
    }
    if (operation === "variance") {
      const { budget_id: budgetId, revision, ...rest } = query
      if (data || key || !budgetId || Object.keys(rest).length > 0) {
        throw new UsageError(help)
      }
      return print(
        await api(`/accounting/budgets/${encodeURIComponent(budgetId)}/variance`, {
          query: { revision },
        }),
      )
    }
    if (operation === "list" && !data && !key && names.every((name) => filters.includes(name))) {
      return print(await api("/accounting/budgets", { query }))
    }
    if (operation === "save" && data && key && names.length === 0) {
      return print(
        await api("/accounting/budgets", {
          method: "POST",
          json: await readJsonObjectFile(data),
          idempotencyKey: key,
        }),
      )
    }
    throw new UsageError(help)
  },
)
