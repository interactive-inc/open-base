import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { factory } from "@/factory"
import { UsageError } from "@/lib/errors"
import { api } from "@/lib/http/client"
import { readJsonObjectFile } from "@/lib/input/read-json-file"

const help = `base invoice list [--id <uuid> --search <text> --history true --from <date> --to <date> --counterparty_id <uuid> --status <status> --kind <invoice|return>]
base invoice save --data <invoice.json> --idempotency-key <uuid>   請求書と返還の請求書の下書き・交付・取消
base invoice payment list [--id <uuid> --search <reference> --from <date> --to <date> --counterparty_id <uuid> --invoice_id <uuid>]
base invoice payment save --data <payment.json> --idempotency-key <uuid>   入金の記録・消し込みのやり直し・取消
base invoice receivables [--counterparty_id <uuid> --overdue_on <date> --offset <n> --limit <n>]   売掛金と期日を過ぎた請求

交付と取消は、一覧の approval_payload を申請し、本人以外の承認を受けた申請番号で行います。
送る相手の連絡先は contact に識別子と最新の版で指し、取引先の主体の連絡先に限ります。交付した版で固定します。
入金は記録だけで、送金や引き落としはしません。`

const catalog = ["id", "search", "history", "offset", "limit"]
const resources = {
  invoice: {
    path: "/accounting/invoices",
    filters: [...catalog, "from", "to", "counterparty_id", "status", "kind"],
  },
  payment: {
    path: "/accounting/invoices/payments",
    filters: [...catalog, "from", "to", "counterparty_id", "invoice_id"],
  },
} as const satisfies Record<string, { path: string; filters: readonly string[] }>
const receivables = ["counterparty_id", "overdue_on", "offset", "limit"]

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
      counterparty_id: z.uuid().optional(),
      invoice_id: z.uuid().optional(),
      status: z.enum(["draft", "issued", "voided", "discarded"]).optional(),
      kind: z.enum(["invoice", "return"]).optional(),
      overdue_on: z.iso.date().optional(),
    }),
  ),
  async (c) => {
    const { data, "idempotency-key": key, help: showHelp, ...query } = c.req.valid("json")
    const first = c.req.param("resource")
    const second = c.req.param("operation")
    const names = Object.keys(query)
    const print = (value: unknown) => c.text(JSON.stringify(value, null, 2))
    if (showHelp || first === undefined) {
      return c.text(help)
    }
    if (first === "receivables") {
      if (
        second === undefined &&
        !data &&
        !key &&
        names.every((name) => receivables.includes(name))
      ) {
        return print(await api("/accounting/invoices/receivables", { query }))
      }
      throw new UsageError(help)
    }
    // `base invoice list` は請求書を、`base invoice payment list` は入金を扱う。
    const payment = first === "payment"
    if (!payment && second !== undefined) {
      throw new UsageError(help)
    }
    const target = payment ? resources.payment : resources.invoice
    const operation = payment ? second : first
    const filters: readonly string[] = target.filters
    const listed = names.every((name) => filters.includes(name))
    if (operation === "list" && !data && !key && listed) {
      return print(await api(target.path, { query }))
    }
    if (operation === "save" && data && key && names.length === 0) {
      return print(
        await api(target.path, {
          method: "POST",
          json: await readJsonObjectFile(data),
          idempotencyKey: key,
        }),
      )
    }
    throw new UsageError(help)
  },
)
