import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { factory } from "@/factory"
import { UsageError } from "@/lib/errors"
import { api } from "@/lib/http/client"
import { readJsonObjectFile } from "@/lib/input/read-json-file"

const help = `base person list [--id <uuid> --search <text> --history true --offset <n> --limit <n>]   社外の人物
base person list --link_kind <kind> --link_id <id>                                    外部リンクで引く
base person save --data <person.json> --idempotency-key <uuid>                         人物の登録と訂正
base person register --data <registration.json> --idempotency-key <uuid>               外部リンクで探し、無ければ作る
base person notes --person <uuid> [--id <uuid> --history true --offset <n> --limit <n>]   人物へのメモ
base person note --person <uuid> --data <note.json> --idempotency-key <uuid>
base person delete --id <uuid> --expected-revision <n>                                 人物を全ての版ごと削除（メモや他の業務の記録が指す人物は削除しない）
base person delete-note --person <uuid> --id <uuid> --expected-revision <n>              メモを全ての版ごと削除

社外の人物は同名でも統合せず、社内の人とも自動で結び付けません。メモは個人情報で、読むと識別子と版が監査に
残ります。外部リンクは別のシステムで同じ人物を指す種類と ID の組です。登録は外部リンクの一致だけで人物を探し、
メールアドレスは種類 email の外部リンクとして渡したときだけ照合します。`

const page = ["id", "history", "offset", "limit"]

export default factory.createHandlers(
  zValidator(
    "json",
    z.strictObject({
      help: z.string().optional(),
      data: z.string().min(1).optional(),
      "idempotency-key": z.uuid().optional(),
      "expected-revision": z.coerce.number().int().positive().max(2147483647).optional(),
      person: z.uuid().optional(),
      id: z.uuid().optional(),
      search: z.string().min(1).max(200).optional(),
      history: z.enum(["true", "false"]).optional(),
      offset: z.coerce.number().int().min(0).optional(),
      limit: z.coerce.number().int().min(1).max(100).optional(),
      link_kind: z.string().min(1).max(64).optional(),
      link_id: z.string().min(1).max(500).optional(),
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
    const { person, ...query } = flags
    const notes = `/external/people/${encodeURIComponent(person ?? "")}/notes`
    const write = async (target: string) =>
      print(
        await api(target, {
          method: "POST",
          json: await readJsonObjectFile(data!),
          idempotencyKey: key,
        }),
      )
    const remove = async (target: string) =>
      // 見ていた版を渡し、その間に変わっていればAPIが断る。
      print(await api(target, { method: "DELETE", query: { expected_revision: expected } }))
    const deletes = !data && !key && expected !== undefined && query.id !== undefined
    if (operation === "delete" && deletes && names.length === 1) {
      return remove(`/external/people/${encodeURIComponent(query.id!)}`)
    }
    if (operation === "delete-note" && person && deletes && names.length === 2) {
      return remove(`${notes}/${encodeURIComponent(query.id!)}`)
    }
    if (expected !== undefined) {
      throw new UsageError(help)
    }
    const reads = !data && !key
    const writes = Boolean(data && key)
    if (operation === "list" && reads && only(...page, "search", "link_kind", "link_id")) {
      return print(await api("/external/people", { query }))
    }
    if (operation === "save" && writes && names.length === 0) {
      return write("/external/people")
    }
    if (operation === "register" && writes && names.length === 0) {
      return write("/external/people/registrations")
    }
    if (operation === "notes" && person && reads && only("person", ...page)) {
      return print(await api(notes, { query }))
    }
    if (operation === "note" && person && writes && only("person")) {
      return write(notes)
    }
    throw new UsageError(help)
  },
)
