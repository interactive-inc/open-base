import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { factory } from "@/factory"
import { UsageError } from "@/lib/errors"
import { api } from "@/lib/http/client"
import { readJsonObjectFile } from "@/lib/input/read-json-file"

const help = `base organization list [--id <uuid> --search <text> --history true --offset <n> --limit <n>]   社外の組織
base organization list --link_kind <kind> --link_id <id>                                     外部リンクで引く
base organization save --data <organization.json> --idempotency-key <uuid>                  組織の登録と訂正
base organization register --data <registration.json> --idempotency-key <uuid>              外部リンクで探し、無ければ作る
base organization departments --organization <uuid> [--id <uuid> --search <text> --history true --offset <n> --limit <n>]
base organization department --organization <uuid> --data <department.json> --idempotency-key <uuid>
base organization chart --organization <uuid> [--on <yyyy-mm-dd>]                           ある日の部署の木
base organization notes --organization <uuid> [--department_id <uuid> --id <uuid> --history true --offset <n> --limit <n>]
base organization note --organization <uuid> --data <note.json> --idempotency-key <uuid>
base organization delete --id <uuid> --expected-revision <n>                               組織を全ての版ごと削除（部署、メモ、他の業務の記録が指す組織は削除しない）
base organization delete-department --organization <uuid> --id <uuid> --expected-revision <n>   部署を全ての版ごと削除（親や統合先、メモ、所属、連絡先が指す部署は削除しない）
base organization delete-note --organization <uuid> --id <uuid> --expected-revision <n>         メモを全ての版ごと削除

社外の組織は社内の組織図とは別に持ちます。部署の期間は開始日を含み終了日を含みません。改称と親の付け替えは
新しい期間で、統合と廃止は最後の期間の終了日と ending で記録します。メモを読むと識別子と版が監査に残ります。
外部リンクは別のシステムで同じ組織を指す種類と ID の組です。登録は外部リンクの一致だけで組織を探し、名称の一致では
探しません。`

const page = ["id", "history", "offset", "limit"]

export default factory.createHandlers(
  zValidator(
    "json",
    z.strictObject({
      help: z.string().optional(),
      data: z.string().min(1).optional(),
      "idempotency-key": z.uuid().optional(),
      "expected-revision": z.coerce.number().int().positive().max(2147483647).optional(),
      organization: z.uuid().optional(),
      department_id: z.uuid().optional(),
      id: z.uuid().optional(),
      search: z.string().min(1).max(200).optional(),
      history: z.enum(["true", "false"]).optional(),
      offset: z.coerce.number().int().min(0).optional(),
      limit: z.coerce.number().int().min(1).max(100).optional(),
      on: z.iso.date().optional(),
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
    const { organization, ...query } = flags
    const path = (resource: string) =>
      `/external/organizations/${encodeURIComponent(organization ?? "")}/${resource}`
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
      return remove(`/external/organizations/${encodeURIComponent(query.id!)}`)
    }
    if (operation === "delete-department" && organization && deletes && names.length === 2) {
      return remove(`${path("departments")}/${encodeURIComponent(query.id!)}`)
    }
    if (operation === "delete-note" && organization && deletes && names.length === 2) {
      return remove(`${path("notes")}/${encodeURIComponent(query.id!)}`)
    }
    if (expected !== undefined) {
      throw new UsageError(help)
    }
    const reads = !data && !key
    const writes = Boolean(data && key)
    if (operation === "list" && reads && only(...page, "search", "link_kind", "link_id")) {
      return print(await api("/external/organizations", { query }))
    }
    if (operation === "save" && writes && names.length === 0) {
      return write("/external/organizations")
    }
    if (operation === "register" && writes && names.length === 0) {
      return write("/external/organizations/registrations")
    }
    if (
      operation === "departments" &&
      organization &&
      reads &&
      only("organization", ...page, "search")
    ) {
      return print(await api(path("departments"), { query }))
    }
    if (operation === "department" && organization && writes && only("organization")) {
      return write(path("departments"))
    }
    if (operation === "chart" && organization && reads && only("organization", "on")) {
      return print(await api(path("chart"), { query }))
    }
    if (
      operation === "notes" &&
      organization &&
      reads &&
      only("organization", ...page, "department_id")
    ) {
      return print(await api(path("notes"), { query }))
    }
    if (operation === "note" && organization && writes && only("organization")) {
      return write(path("notes"))
    }
    throw new UsageError(help)
  },
)
