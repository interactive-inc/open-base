import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { factory } from "@/factory"
import { UsageError } from "@/lib/errors"
import { api } from "@/lib/http/client"
import { readJsonObjectFile } from "@/lib/input/read-json-file"

const help = `base expense list [--id <uuid> --search <text> --history true --from <date> --to <date> --min_minor <yen> --max_minor <yen> --counterparty_id <uuid> --employee_id <id> --status <status> --scan_input_over <days>]
base expense save --data <expense.json> --idempotency-key <uuid>   経費の下書き・訂正・承認の記録・払い戻しの記録・取消・取り下げ

承認と取消は、一覧の approval_payload を申請し、本人以外の承認を受けた申請番号で行います。
払い戻しは払い戻した事実の記録だけで、送金はしません。`

const filters = [
  "id",
  "search",
  "history",
  "offset",
  "limit",
  "from",
  "to",
  "min_minor",
  "max_minor",
  "counterparty_id",
  "employee_id",
  "status",
  "scan_input_over",
]

export default factory.createHandlers(
  zValidator(
    "json",
    z.strictObject({
      help: z.string().optional(),
      data: z.string().min(1).optional(),
      "idempotency-key": z.uuid().optional(),
      id: z.uuid().optional(),
      search: z.string().min(1).max(200).optional(),
      history: z.enum(["true", "false"]).optional(),
      offset: z.coerce.number().int().min(0).optional(),
      limit: z.coerce.number().int().min(1).max(100).optional(),
      from: z.iso.date().optional(),
      to: z.iso.date().optional(),
      min_minor: z.coerce.number().int().min(0).optional(),
      max_minor: z.coerce.number().int().min(0).optional(),
      counterparty_id: z.uuid().optional(),
      employee_id: z.string().min(1).max(100).optional(),
      status: z.enum(["draft", "approved", "reimbursed", "voided", "discarded"]).optional(),
      scan_input_over: z.coerce.number().int().min(0).max(3650).optional(),
    }),
  ),
  async (c) => {
    const { data, "idempotency-key": key, help: showHelp, ...query } = c.req.valid("json")
    const operation = c.req.param("operation")
    const names = Object.keys(query)
    const print = (value: unknown) => c.text(JSON.stringify(value, null, 2))
    if (showHelp || operation === undefined) {
      return c.text(help)
    }
    if (operation === "list" && !data && !key && names.every((name) => filters.includes(name))) {
      return print(await api("/accounting/expenses", { query }))
    }
    if (operation === "save" && data && key && names.length === 0) {
      return print(
        await api("/accounting/expenses", {
          method: "POST",
          json: await readJsonObjectFile(data),
          idempotencyKey: key,
        }),
      )
    }
    throw new UsageError(help)
  },
)
