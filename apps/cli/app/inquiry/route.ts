import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { factory } from "@/factory"
import { UsageError } from "@/lib/errors"
import { api } from "@/lib/http/client"
import { readJsonObjectFile } from "@/lib/input/read-json-file"

const help = `base inquiry list [--person_id <uuid> --organization_id <uuid> --counterparty_id <uuid> --employee_id <uuid> --assignee_id <uuid> --status <status> --id <uuid> --search <text> --history true --offset <n> --limit <n>]
base inquiry save --data <inquiry.json> --idempotency-key <uuid>                       問い合わせの受け付けと状態・担当者の変更
base inquiry entries --inquiry <uuid> [--offset <n> --limit <n>]                      回答と社内のメモ
base inquiry append --inquiry <uuid> --data <entry.json> --idempotency-key <uuid>     回答とメモの追記と訂正
base inquiry links --inquiry <uuid> [--id <uuid> --history true --offset <n> --limit <n>]   台帳にいない相手の結び付け
base inquiry link --inquiry <uuid> --data <link.json> --idempotency-key <uuid>
base inquiry harassment --inquiry <uuid> [--history true --offset <n> --limit <n>]   カスタマーハラスメントの事案
base inquiry flag --inquiry <uuid> --data <case.json> --idempotency-key <uuid>        申し出と引き上げ
base inquiry disclosure --person_id <uuid> [--offset <n> --limit <n>]                 本人の問い合わせの開示
base inquiry erase --inquiry <uuid> --data <erasure.json> --idempotency-key <uuid>    内容の消去

問い合わせの件名、内容、経路、受け付けた日時、相手は最初の版から変えません。終了した問い合わせは再開で同じ
問い合わせを続けます。回答とメモは追記だけで、訂正は元の記録を指す新しい記録として足します。回答は記録するだけで
送りません。台帳にいない相手は名前と住所を受け取ったまま残し、人物や組織への結び付けは人の確認か法人番号の一致で
確定します。個人番号に見える12桁の数字を含む内容は受け付けません。内部通報はここで受け付けません。`

const page = ["id", "history", "offset", "limit"]

export default factory.createHandlers(
  zValidator(
    "json",
    z.strictObject({
      help: z.string().optional(),
      data: z.string().min(1).optional(),
      "idempotency-key": z.uuid().optional(),
      inquiry: z.uuid().optional(),
      person_id: z.uuid().optional(),
      organization_id: z.uuid().optional(),
      counterparty_id: z.uuid().optional(),
      employee_id: z.uuid().optional(),
      assignee_id: z.uuid().optional(),
      status: z
        .enum(["new", "in_progress", "waiting_on_customer", "resolved", "closed", "reopened"])
        .optional(),
      id: z.uuid().optional(),
      search: z.string().min(1).max(200).optional(),
      history: z.enum(["true", "false"]).optional(),
      offset: z.coerce.number().int().min(0).optional(),
      limit: z.coerce.number().int().min(1).max(100).optional(),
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
    const { inquiry, ...query } = flags
    const path = (resource: string) =>
      `/support/inquiries/${encodeURIComponent(inquiry ?? "")}/${resource}`
    const write = async (target: string) =>
      print(
        await api(target, {
          method: "POST",
          json: await readJsonObjectFile(data!),
          idempotencyKey: key,
        }),
      )
    const reads = !data && !key
    const writes = Boolean(data && key)
    const scoped = (...allowed: string[]) => Boolean(inquiry) && only("inquiry", ...allowed)
    if (
      operation === "list" &&
      reads &&
      only(
        ...page,
        "search",
        "person_id",
        "organization_id",
        "counterparty_id",
        "employee_id",
        "assignee_id",
        "status",
      )
    ) {
      return print(await api("/support/inquiries", { query }))
    }
    if (operation === "save" && writes && names.length === 0) {
      return write("/support/inquiries")
    }
    if (operation === "entries" && reads && scoped("offset", "limit")) {
      return print(await api(path("entries"), { query }))
    }
    if (operation === "append" && writes && scoped()) {
      return write(path("entries"))
    }
    if (operation === "links" && reads && scoped(...page)) {
      return print(await api(path("links"), { query }))
    }
    if (operation === "link" && writes && scoped()) {
      return write(path("links"))
    }
    if (operation === "harassment" && reads && scoped("history", "offset", "limit")) {
      return print(await api(path("harassment"), { query }))
    }
    if (operation === "flag" && writes && scoped()) {
      return write(path("harassment"))
    }
    if (
      operation === "disclosure" &&
      reads &&
      query.person_id &&
      only("person_id", "offset", "limit")
    ) {
      return print(await api("/support/inquiries/disclosure", { query }))
    }
    if (operation === "erase" && writes && scoped()) {
      return write(path("erasure"))
    }
    throw new UsageError(help)
  },
)
