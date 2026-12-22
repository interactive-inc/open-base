import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { factory } from "@/factory"
import { UsageError } from "@/lib/errors"
import { api } from "@/lib/http/client"
import { readJsonObjectFile } from "@/lib/input/read-json-file"

const help = `base affiliation list [--person_id <uuid> --organization_id <uuid> --department_id <uuid> --id <uuid> --search <text> --history true --offset <n> --limit <n>]
base affiliation save --data <affiliation.json> --idempotency-key <uuid>                 所属の記録と訂正
base affiliation roles --affiliation <uuid> [--id <uuid> --history true --offset <n> --limit <n>]   決裁の流れでの役割
base affiliation role --affiliation <uuid> --data <role.json> --idempotency-key <uuid>
base affiliation notes --affiliation <uuid> [--id <uuid> --history true --offset <n> --limit <n>]   所属へのメモ
base affiliation note --affiliation <uuid> --data <note.json> --idempotency-key <uuid>
base affiliation delete --id <uuid> --expected-revision <n>                              所属を全ての版ごと削除（役割、メモ、異動元、連絡先が指す所属は削除しない）
base affiliation delete-role --affiliation <uuid> --id <uuid> --expected-revision <n>    役割を全ての版ごと削除
base affiliation delete-note --affiliation <uuid> --id <uuid> --expected-revision <n>    メモを全ての版ごと削除

社外の人物が、どの組織のどの部署に、どの役職で、いつからいつまでいたかを記録します。期間は開始日を含み終了日を
含みません。同じ人物、組織、部署の期間は重ねられません。異動は次の所属を先に記録し、この所属を ending transferred
で終えます。役割は自社が把握した情報で、根拠と確かめた日を一緒に記録します。メモを読むと識別子と版が監査に残ります。`

const page = ["id", "history", "offset", "limit"]

export default factory.createHandlers(
  zValidator(
    "json",
    z.strictObject({
      help: z.string().optional(),
      data: z.string().min(1).optional(),
      "idempotency-key": z.uuid().optional(),
      "expected-revision": z.coerce.number().int().positive().max(2147483647).optional(),
      affiliation: z.uuid().optional(),
      person_id: z.uuid().optional(),
      organization_id: z.uuid().optional(),
      department_id: z.uuid().optional(),
      id: z.uuid().optional(),
      search: z.string().min(1).max(200).optional(),
      history: z.enum(["true", "false"]).optional(),
      offset: z.coerce.number().int().min(0).optional(),
      limit: z.coerce.number().int().min(1).max(100).optional(),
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
    const { affiliation, ...query } = flags
    const path = (resource: string) =>
      `/external/affiliations/${encodeURIComponent(affiliation ?? "")}/${resource}`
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
      return remove(`/external/affiliations/${encodeURIComponent(query.id!)}`)
    }
    if (operation === "delete-role" && affiliation && deletes && names.length === 2) {
      return remove(`${path("roles")}/${encodeURIComponent(query.id!)}`)
    }
    if (operation === "delete-note" && affiliation && deletes && names.length === 2) {
      return remove(`${path("notes")}/${encodeURIComponent(query.id!)}`)
    }
    if (expected !== undefined) {
      throw new UsageError(help)
    }
    const reads = !data && !key
    const writes = Boolean(data && key)
    if (
      operation === "list" &&
      reads &&
      only(...page, "search", "person_id", "organization_id", "department_id")
    ) {
      return print(await api("/external/affiliations", { query }))
    }
    if (operation === "save" && writes && names.length === 0) {
      return write("/external/affiliations")
    }
    if (operation === "roles" && affiliation && reads && only("affiliation", ...page)) {
      return print(await api(path("roles"), { query }))
    }
    if (operation === "role" && affiliation && writes && only("affiliation")) {
      return write(path("roles"))
    }
    if (operation === "notes" && affiliation && reads && only("affiliation", ...page)) {
      return print(await api(path("notes"), { query }))
    }
    if (operation === "note" && affiliation && writes && only("affiliation")) {
      return write(path("notes"))
    }
    throw new UsageError(help)
  },
)
