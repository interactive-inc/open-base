import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { factory } from "@/factory"
import { UsageError } from "@/lib/errors"
import { api } from "@/lib/http/client"
import { readJsonObjectFile } from "@/lib/input/read-json-file"

const help = `base journal account list [--id <uuid> --search <code> --history true --offset <n> --limit <n>]
base journal account save --data <account.json> --idempotency-key <uuid>   勘定科目の版を足す
base journal entry list [--from <date> --to <date> --min_amount <n> --max_amount <n> --counterparty_id <uuid> --status <status> --search <text>]
base journal entry save --data <entry.json> --idempotency-key <uuid> [--step-up <token>]   仕訳の下書き・計上・取消
base journal period list [--id <uuid> --history true]
base journal period save --data <period.json> --idempotency-key <uuid> [--step-up <token>]   締めと解除の申請・確定
base journal ledger --account_code <code> --from <date> --to <date> [--sub_account_code <code> --counterparty_id <uuid>]
base journal trial-balance --from <date> --to <date>

計上と締めの確定は、一覧の approval_payload を申請し、本人以外の承認を受けた申請番号で行います。
取消の仕訳の計上と、締めと解除の確定には base step-up で発行したトークンを --step-up に渡します。`

const resources: Readonly<Record<string, string | undefined>> = {
  account: "/accounting/journals/accounts",
  entry: "/accounting/journals/entries",
  period: "/accounting/journals/periods",
}
const catalog = ["id", "search", "history", "offset", "limit"]
const filters: Readonly<Record<string, readonly string[]>> = {
  account: catalog,
  entry: [...catalog, "from", "to", "min_amount", "max_amount", "counterparty_id", "status"],
  period: catalog,
}
const books: Readonly<Record<string, { path: string; flags: readonly string[] }>> = {
  ledger: {
    path: "/accounting/journals/ledgers",
    flags: ["account_code", "sub_account_code", "counterparty_id", "from", "to", "offset", "limit"],
  },
  "trial-balance": { path: "/accounting/journals/trial-balances", flags: ["from", "to"] },
}
const integer = z.coerce.number().int().min(0).optional()

export default factory.createHandlers(
  zValidator(
    "json",
    z.strictObject({
      help: z.string().optional(),
      data: z.string().min(1).optional(),
      "idempotency-key": z.uuid().optional(),
      "step-up": z
        .string()
        .regex(/^[0-9a-f]{64}$/)
        .optional(),
      id: z.uuid().optional(),
      search: z.string().min(1).max(200).optional(),
      history: z.enum(["true", "false"]).optional(),
      offset: integer,
      limit: z.coerce.number().int().min(1).max(100).optional(),
      from: z.iso.date().optional(),
      to: z.iso.date().optional(),
      min_amount: integer,
      max_amount: integer,
      counterparty_id: z.uuid().optional(),
      status: z.enum(["draft", "posted", "discarded"]).optional(),
      account_code: z.string().min(1).max(20).optional(),
      sub_account_code: z.string().min(1).max(20).optional(),
    }),
  ),
  async (c) => {
    const {
      data,
      "idempotency-key": key,
      "step-up": stepUp,
      help: showHelp,
      ...query
    } = c.req.valid("json")
    const resource = c.req.param("resource")
    const operation = c.req.param("operation")
    const names = Object.keys(query)
    const print = (value: unknown) => c.text(JSON.stringify(value, null, 2))
    if (showHelp || resource === undefined) {
      return c.text(help)
    }
    const path = resources[resource]
    const listed = names.every((name) => filters[resource]?.includes(name))
    if (path && operation === "list" && !data && !key && !stepUp && listed) {
      return print(await api(path, { query }))
    }
    // 勘定科目は再認証を求めないので、トークンを受け取らない。
    const accepts = stepUp === undefined || resource !== "account"
    if (path && operation === "save" && data && key && names.length === 0 && accepts) {
      return print(
        await api(path, {
          method: "POST",
          json: await readJsonObjectFile(data),
          idempotencyKey: key,
          stepUpToken: stepUp,
        }),
      )
    }
    const book = books[resource]
    const shown = names.every((name) => book?.flags.includes(name))
    if (book && operation === undefined && !data && !key && !stepUp && shown) {
      return print(await api(book.path, { query }))
    }
    throw new UsageError(help)
  },
)
