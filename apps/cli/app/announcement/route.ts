import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { factory } from "@/factory"
import { UsageError } from "@/lib/errors"
import { api } from "@/lib/http/client"
import { readJsonObjectFile } from "@/lib/input/read-json-file"

const help = `base announcement list [--id <uuid> --search <text> --history true --pending true --offset <n> --limit <n>]
base announcement save --data <announcement.json> --idempotency-key <uuid>   告知の下書き・訂正・掲載・掲載後の訂正・取り下げ
base announcement acknowledgments --id <uuid>                                対象者ごとの確認と、未確認の人に知らせた記録
base announcement acknowledge --id <uuid> --revision <n> --idempotency-key <uuid>
base announcement remind --id <uuid> --revision <n> [--reason <text>] --idempotency-key <uuid>
base announcement delete --id <uuid> --expected-revision <n>                 告知を確認と通知の記録ごと全ての版で削除

掲載すると、その日に在籍する対象者を版に固定して通知します。確認するのは最新の本文の版です。`

const filters = ["id", "search", "history", "pending", "offset", "limit"]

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
      pending: z.enum(["true", "false"]).optional(),
      offset: z.coerce.number().int().min(0).optional(),
      limit: z.coerce.number().int().min(1).max(100).optional(),
      revision: z.coerce.number().int().min(1).optional(),
      reason: z.string().trim().min(1).max(1000).optional(),
    }),
  ),
  async (c) => {
    const {
      data,
      "idempotency-key": key,
      "expected-revision": expected,
      help: showHelp,
      ...flags
    } = c.req.valid("json")
    const operation = c.req.param("operation")
    const names = Object.keys(flags)
    const only = (...allowed: string[]) => names.every((name) => allowed.includes(name))
    const print = (value: unknown) => c.text(JSON.stringify(value, null, 2))
    if (showHelp || operation === undefined) {
      return c.text(help)
    }
    const { id, revision, reason } = flags
    const path = (resource: string) =>
      `/knowledge/announcements/${encodeURIComponent(id ?? "")}/${resource}`
    if (operation === "delete" && id && expected !== undefined && !data && !key && only("id")) {
      return print(
        await api(`/knowledge/announcements/${encodeURIComponent(id)}`, {
          method: "DELETE",
          query: { expected_revision: expected },
        }),
      )
    }
    if (expected !== undefined) {
      throw new UsageError(help)
    }
    if (operation === "list" && !data && !key && names.every((name) => filters.includes(name))) {
      return print(await api("/knowledge/announcements", { query: flags }))
    }
    if (operation === "save" && data && key && names.length === 0) {
      return print(
        await api("/knowledge/announcements", {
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
    if (
      operation === "remind" &&
      id &&
      revision &&
      key &&
      !data &&
      only("id", "revision", "reason")
    ) {
      return print(
        await api(path("reminders"), {
          method: "POST",
          json: reason === undefined ? { revision } : { revision, reason },
          idempotencyKey: key,
        }),
      )
    }
    throw new UsageError(help)
  },
)
