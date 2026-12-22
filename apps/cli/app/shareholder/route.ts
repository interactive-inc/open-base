import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { factory } from "@/factory"
import { UsageError } from "@/lib/errors"
import { api } from "@/lib/http/client"
import { readJsonObjectFile } from "@/lib/input/read-json-file"

const help = `base shareholder classes [--id <uuid> --history true --offset <n> --limit <n>]   株式の種類と発行済みの総数
base shareholder class-save --data <class.json> --idempotency-key <uuid>               種類の登録と新しい版
base shareholder list [--id <uuid> --offset <n> --limit <n>]                            名簿の記載の最新の版
base shareholder show --shareholder <uuid>                                              記載の版・結び付け・今の持株
base shareholder save --data <shareholder.json> --idempotency-key <uuid>               記載の登録と新しい版
base shareholder link --shareholder <uuid> --data <link.json> --idempotency-key <uuid> 社外の人物か組織との結び付け（人のセッションだけ）
base shareholder movements [--id <uuid> --shareholder_id <uuid> --class_id <uuid> --offset <n> --limit <n>]
base shareholder move --data <movement.json> --idempotency-key <uuid>                  異動の記録（人のセッションだけ）
base shareholder register [--as_of <yyyy-mm-dd>]                                       ある日の名簿と持株
base shareholder inspections [--id <uuid> --status received|complied|refused --history true --offset <n> --limit <n>]
base shareholder inspection --data <inspection.json> --idempotency-key <uuid>          閲覧と謄写の請求と対応（拒むのは人のセッションだけ）

氏名と住所は名簿に書いたとおりに残し、社外の人物や従業員とは自動で結び付けません。個人の株主の氏名と住所は
shareholder:personal:read を持つ人にだけ返します。異動は有効日の順に足し、持株が負になる異動と、種類の持株の
合計が有効日の発行済みの総数と合わない異動は記録しません。譲渡の承認や名義書換の可否は判定せず、決めたことを
記録するだけです。閲覧と謄写の請求を拒むときは会社法125条3項の事由を一つ選びます。`

const page = ["id", "offset", "limit"]

export default factory.createHandlers(
  zValidator(
    "json",
    z.strictObject({
      help: z.string().optional(),
      data: z.string().min(1).optional(),
      "idempotency-key": z.uuid().optional(),
      shareholder: z.uuid().optional(),
      id: z.uuid().optional(),
      history: z.enum(["true", "false"]).optional(),
      shareholder_id: z.uuid().optional(),
      class_id: z.uuid().optional(),
      as_of: z.iso.date().optional(),
      status: z.enum(["received", "complied", "refused"]).optional(),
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
    const { shareholder, ...query } = flags
    const root = "/governance"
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
    const entry = (resource?: string) =>
      `${root}/shareholders/${encodeURIComponent(shareholder ?? "")}${resource ? `/${resource}` : ""}`
    if (operation === "classes" && reads && only(...page, "history")) {
      return print(await api(`${root}/shareholder-classes`, { query }))
    }
    if (operation === "class-save" && writes && names.length === 0) {
      return write(`${root}/shareholder-classes`)
    }
    if (operation === "list" && reads && only(...page)) {
      return print(await api(`${root}/shareholders`, { query }))
    }
    if (operation === "show" && reads && shareholder && only("shareholder")) {
      return print(await api(entry()))
    }
    if (operation === "save" && writes && names.length === 0) {
      return write(`${root}/shareholders`)
    }
    if (operation === "link" && writes && shareholder && only("shareholder")) {
      return write(entry("links"))
    }
    if (operation === "movements" && reads && only(...page, "shareholder_id", "class_id")) {
      return print(await api(`${root}/shareholder-movements`, { query }))
    }
    if (operation === "move" && writes && names.length === 0) {
      return write(`${root}/shareholder-movements`)
    }
    if (operation === "register" && reads && only("as_of")) {
      return print(await api(`${root}/shareholder-register`, { query }))
    }
    if (operation === "inspections" && reads && only(...page, "status", "history")) {
      return print(await api(`${root}/shareholder-inspections`, { query }))
    }
    if (operation === "inspection" && writes && names.length === 0) {
      return write(`${root}/shareholder-inspections`)
    }
    throw new UsageError(help)
  },
)
