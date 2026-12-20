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

/** 危険度が低く、全ての版ごと消せる台帳。 */
const deletable = new Set(["recognition", "development"])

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
base ${catalog} save --data <record.json> --idempotency-key <uuid>${deletable.has(catalog) ? `\nbase ${catalog} delete --id <uuid> --expected-revision <n>   自分の記録を全ての版ごと削除` : ""}`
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
    if (showHelp || operation === undefined) return c.text(help)
    if (operation === "delete" && deletable.has(catalog)) {
      // 見ていた版を渡し、その間に変わっていればAPIが断る。
      const { id, ...rest } = query
      if (data || key || id === undefined || expected === undefined || Object.keys(rest).length > 0)
        throw new UsageError(help)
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
    if (expected !== undefined) throw new UsageError(help)
    if (operation === "list" && data === undefined && key === undefined)
      return c.text(JSON.stringify(await api(path, { query }), null, 2))
    if (operation === "save" && data && key && Object.keys(query).length === 0) {
      const json = await readJsonObjectFile(data)
      return c.text(
        JSON.stringify(await api(path, { method: "POST", json, idempotencyKey: key }), null, 2),
      )
    }
    throw new UsageError(help)
  })
}
