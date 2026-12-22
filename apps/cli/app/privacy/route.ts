import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { factory } from "@/factory"
import { UsageError } from "@/lib/errors"
import { api } from "@/lib/http/client"
import { readJsonObjectFile } from "@/lib/input/read-json-file"

const help = `base privacy list [--person_id <uuid> --employee_id <uuid> --kind <kind> --status <status> --id <uuid> --history true --offset <n> --limit <n>]
base privacy save --data <request.json> --idempotency-key <uuid>                       請求の受け付けと状態・対応の変更
base privacy verifications --request <uuid> [--offset <n> --limit <n>]                 本人確認の記録
base privacy verify --request <uuid> --data <verification.json> --idempotency-key <uuid>   本人と代理人の確認（人のセッションだけ）
base privacy actions --request <uuid> [--offset <n> --limit <n>]                       開示・訂正・停止・消去の対応
base privacy record --request <uuid> --data <action.json> --idempotency-key <uuid>     訂正の参照と利用の停止
base privacy disclose --request <uuid> --data <disclosure.json> --idempotency-key <uuid>   本人の記録の書き出し
base privacy erase --request <uuid> --data <erasure.json> --idempotency-key <uuid>     消去の引き渡しと消せない理由
base privacy provisions [--person_id <uuid> --employee_id <uuid> --organization_id <uuid> --direction provided|received --id <uuid> --history true --offset <n> --limit <n>]
base privacy provide --data <provision.json> --idempotency-key <uuid>                  第三者提供と受領の記録
base privacy notices [--id <uuid> --search <text> --history true --offset <n> --limit <n>]   保有個人データの公表事項
base privacy publish --data <notice.json> --idempotency-key <uuid>                     公表事項の新しい版

請求の種類、請求者、代理人、受け付けた日時は最初の版から変えません。回答の期日は利用者が決め、法定の期限は
計算しません。応じる、一部応じる、断るの記録には本人確認が要り、一部応じると断るは提案した人と別の人の承認を経て、
人のセッションで記録します。開示は記録の識別子と版だけを残し、写しを持ちません。訂正は持ち主の業務の操作で
直してから版を参照します。消去は持ち主の業務に引き渡し、ここで直接消しません。提供の記録の保存期限は記録の
作成の方法から決めます。`

const page = ["id", "history", "offset", "limit"]

export default factory.createHandlers(
  zValidator(
    "json",
    z.strictObject({
      help: z.string().optional(),
      data: z.string().min(1).optional(),
      "idempotency-key": z.uuid().optional(),
      request: z.uuid().optional(),
      person_id: z.uuid().optional(),
      employee_id: z.uuid().optional(),
      organization_id: z.uuid().optional(),
      kind: z
        .enum([
          "disclosure",
          "correction",
          "suspension",
          "erasure",
          "third_party_stop",
          "provision_record_disclosure",
        ])
        .optional(),
      status: z
        .enum([
          "received",
          "verifying",
          "in_progress",
          "responded",
          "partially_responded",
          "refused",
          "withdrawn",
        ])
        .optional(),
      direction: z.enum(["provided", "received"]).optional(),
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
    const { request, ...query } = flags
    const root = "/compliance/privacy-requests"
    const path = (resource: string) => `${root}/${encodeURIComponent(request ?? "")}/${resource}`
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
    const scoped = (...allowed: string[]) => Boolean(request) && only("request", ...allowed)
    if (
      operation === "list" &&
      reads &&
      only(...page, "person_id", "employee_id", "kind", "status")
    ) {
      return print(await api(root, { query }))
    }
    if (operation === "save" && writes && names.length === 0) {
      return write(root)
    }
    if (operation === "verifications" && reads && scoped("offset", "limit")) {
      return print(await api(path("verifications"), { query }))
    }
    if (operation === "verify" && writes && scoped()) {
      return write(path("verifications"))
    }
    if (operation === "actions" && reads && scoped("offset", "limit")) {
      return print(await api(path("actions"), { query }))
    }
    if (operation === "record" && writes && scoped()) {
      return write(path("actions"))
    }
    if (operation === "disclose" && writes && scoped()) {
      return write(path("disclosures"))
    }
    if (operation === "erase" && writes && scoped()) {
      return write(path("erasures"))
    }
    if (
      operation === "provisions" &&
      reads &&
      only(...page, "person_id", "employee_id", "organization_id", "direction")
    ) {
      return print(await api("/compliance/privacy-provisions", { query }))
    }
    if (operation === "provide" && writes && names.length === 0) {
      return write("/compliance/privacy-provisions")
    }
    if (operation === "notices" && reads && only(...page, "search")) {
      return print(await api("/compliance/privacy-notices", { query }))
    }
    if (operation === "publish" && writes && names.length === 0) {
      return write("/compliance/privacy-notices")
    }
    throw new UsageError(help)
  },
)
