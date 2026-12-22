import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { factory } from "@/factory"
import { UsageError } from "@/lib/errors"
import { api } from "@/lib/http/client"
import { readJsonObjectFile } from "@/lib/input/read-json-file"

const flagsSchema = z.strictObject({
  help: z.string().optional(),
  data: z.string().min(1).optional(),
  "idempotency-key": z.uuid().optional(),
  "expected-revision": z.coerce.number().int().positive().max(2147483647).optional(),
  id: z.uuid().optional(),
  search: z.string().min(1).max(200).optional(),
  subject: z.string().trim().min(1).max(200).optional(),
  as_of: z.iso.date().optional(),
  due_by: z.iso.date().optional(),
  history: z.enum(["true", "false"]).optional(),
  offset: z.coerce.number().int().min(0).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
})

/** 全ての版ごと消せる台帳と、削除の説明。 */
const deletable: Partial<Record<string, string>> = {
  recognition: "自分の記録を全ての版ごと削除",
  development: "自分の記録を全ての版ごと削除",
  booking: "自分の予約を全ての版ごと削除（始まった後も消せる）",
  equipment: "備品か施設を全ての版ごと削除（予約が指す施設は削除しない）",
  meeting: "自分が作った面談を全ての版ごと削除",
  survey: "自分が作ったアンケートを回答ごと全ての版ごと削除",
  "survey-response": "自分の回答を全ての版ごと削除",
  document: "自分の資料を全ての版ごと削除（決定の記録と、出典に挙がる資料は削除しない）",
  offering: "商品・サービスを全ての版ごと削除（在庫・見積・受注・案件が指す商品は削除しない）",
  activity: "営業活動を全ての版ごと削除",
  opportunity: "商談を全ての版ごと削除（活動・見積・受注・見込みの写しが指す商談は削除しない）",
  counterparty:
    "取引先を全ての版ごと削除（商談・見積・受注・契約・購買・請求・経費・仕訳・案件などが指す取引先は削除しない）",
}

export function catalogRoute(
  catalog:
    | "counterparty"
    | "survey-response"
    | "survey"
    | "meeting"
    | "development"
    | "document"
    | "leave"
    | "schedule"
    | "shift"
    | "equipment"
    | "booking"
    | "recognition"
    | "order"
    | "contract"
    | "purchase"
    | "quotation"
    | "activity"
    | "opportunity"
    | "offering",
) {
  const path = {
    counterparty: "/external/counterparties",
    "survey-response": "/talent/responses",
    survey: "/talent/surveys",
    meeting: "/talent/meetings",
    development: "/talent/development",
    document: "/knowledge/documents",
    leave: "/attendance/leave",
    schedule: "/attendance/schedules",
    shift: "/attendance/shifts",
    equipment: "/asset/equipment",
    booking: "/asset/bookings",
    recognition: "/talent/recognition",
    order: "/commerce/orders",
    contract: "/commerce/contracts",
    purchase: "/commerce/purchases",
    quotation: "/commerce/quotations",
    activity: "/commerce/activities",
    opportunity: "/commerce/opportunities",
    offering: "/catalog/offerings",
  }[catalog]
  const help = `base ${catalog} list [--id <uuid> ${catalog === "document" ? "--subject <text> --as_of <date> " : ""}${catalog === "contract" || catalog === "purchase" ? "--due_by <date> " : ""}--search <text> --history true --offset <n> --limit <n>]
base ${catalog} save --data <record.json> --idempotency-key <uuid>${deletable[catalog] ? `\nbase ${catalog} delete --id <uuid> --expected-revision <n>   ${deletable[catalog]}` : ""}`
  return factory.createHandlers(zValidator("json", flagsSchema), async (c) => {
    const operation = c.req.param("operation")
    const flags = c.req.valid("json")
    const {
      data,
      "idempotency-key": key,
      "expected-revision": expected,
      help: showHelp,
      ...query
    } = flags
    if (showHelp || operation === undefined) {
      return c.text(help)
    }
    if (operation === "delete" && deletable[catalog]) {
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
      return c.text(
        JSON.stringify(
          await api(`${path}/${encodeURIComponent(id)}`, {
            method: "DELETE",
            query: { expected_revision: expected },
          }),
          null,
          2,
        ),
      )
    }
    if (expected !== undefined) {
      throw new UsageError(help)
    }
    if (operation === "list" && data === undefined && key === undefined) {
      return c.text(JSON.stringify(await api(path, { query }), null, 2))
    }
    if (operation === "save" && data && key && Object.keys(query).length === 0) {
      const json = await readJsonObjectFile(data)
      return c.text(
        JSON.stringify(await api(path, { method: "POST", json, idempotencyKey: key }), null, 2),
      )
    }
    throw new UsageError(help)
  })
}
