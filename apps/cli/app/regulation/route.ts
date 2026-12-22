import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { factory } from "@/factory"
import { UsageError } from "@/lib/errors"
import { api } from "@/lib/http/client"
import { readJsonObjectFile } from "@/lib/input/read-json-file"

const kinds = ["work_rules", "rule", "overtime_agreement", "agreement"] as const

const help = `base regulation list [--id <uuid> --search <text> --history true --status draft|established|cancelled --kind <kind> --expires_by <yyyy-mm-dd> --offset <n> --limit <n>]
base regulation save --data <regulation.json> --idempotency-key <uuid>   規程と協定の版の下書き・確定・取消
base regulation effective [--on <yyyy-mm-dd> --kind <kind>]              その日に有効で周知を記録した版
base regulation events --id <uuid>                                       周知・届出・意見の聴取・知らせた記録と取消
base regulation event --id <uuid> --data <event.json> --idempotency-key <uuid>
base regulation acknowledgments --id <uuid>                              従業員ごとの確認
base regulation acknowledge --id <uuid> --revision <n> --idempotency-key <uuid>

kind は work_rules|rule|overtime_agreement|agreement です。確定は、一覧の approval_payload を申請し、
下書きを記録した人以外の承認を受けた申請番号で行います。周知の記録の無い版は有効な版として返しません。`

const filters = ["id", "search", "history", "offset", "limit", "status", "kind", "expires_by"]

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
      status: z.enum(["draft", "established", "cancelled"]).optional(),
      kind: z.enum(kinds).optional(),
      expires_by: z.iso.date().optional(),
      on: z.iso.date().optional(),
      revision: z.coerce.number().int().min(1).optional(),
    }),
  ),
  async (c) => {
    const { data, "idempotency-key": key, help: showHelp, ...flags } = c.req.valid("json")
    const operation = c.req.param("operation")
    const names = Object.keys(flags)
    const only = (...allowed: string[]) => names.every((name) => allowed.includes(name))
    const print = (value: unknown) => c.text(JSON.stringify(value, null, 2))
    if (showHelp || operation === undefined) {
      return c.text(help)
    }
    const { id, revision } = flags
    const path = (resource: string) =>
      `/governance/regulations/${encodeURIComponent(id ?? "")}/${resource}`
    if (operation === "list" && !data && !key && only(...filters)) {
      return print(await api("/governance/regulations", { query: flags }))
    }
    if (operation === "save" && data && key && names.length === 0) {
      return print(
        await api("/governance/regulations", {
          method: "POST",
          json: await readJsonObjectFile(data),
          idempotencyKey: key,
        }),
      )
    }
    if (operation === "effective" && !data && !key && only("on", "kind")) {
      return print(
        await api("/governance/regulations/effective", {
          query: { on: flags.on, kind: flags.kind },
        }),
      )
    }
    if (operation === "events" && id && !data && !key && only("id")) {
      return print(await api(path("events")))
    }
    if (operation === "event" && id && data && key && only("id")) {
      return print(
        await api(path("events"), {
          method: "POST",
          json: await readJsonObjectFile(data),
          idempotencyKey: key,
        }),
      )
    }
    if (operation === "acknowledgments" && id && !data && !key && only("id")) {
      return print(await api(path("acknowledgments")))
    }
    if (operation === "acknowledge" && id && revision && key && !data && only("id", "revision")) {
      return print(
        await api(path("acknowledgments"), {
          method: "POST",
          json: { revision },
          idempotencyKey: key,
        }),
      )
    }
    throw new UsageError(help)
  },
)
