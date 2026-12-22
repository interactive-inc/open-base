import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { factory } from "@/factory"
import { UsageError } from "@/lib/errors"
import { api } from "@/lib/http/client"
import { readJsonObjectFile } from "@/lib/input/read-json-file"

const help = `base incident list [--status open|closed --kind <kind> --id <uuid> --offset <n> --limit <n>]
base incident show --incident <uuid>                                              版の履歴・判定・報告の記録・期限
base incident save --data <incident.json> --idempotency-key <uuid>               事故の登録と新しい版
base incident entries --incident <uuid> [--offset <n> --limit <n>]               調査・封じ込め・復旧・再発防止の経過
base incident append --incident <uuid> --data <entry.json> --idempotency-key <uuid>   経過の追記と訂正
base incident judge --incident <uuid> --data <judgment.json> --idempotency-key <uuid> 報告の要否の判定（人のセッションだけ）
base incident report --incident <uuid> --data <report.json> --idempotency-key <uuid>  送った報告と通知の記録（人のセッションだけ）
base incident remind --incident <uuid> --deadline preliminary|final|gdpr        担当者に期限を通知
base incident deadlines [--within_days <n> --offset <n> --limit <n>]             期限の近い対応中の事故

発見した日時と発見者は最初の版から変えません。期限は発見した日時から求め、報告の要否の判定の前でも示します。
速報の3から5日は委員会の指針の目安で、法令の期限ではありません。確報は発見した日を1日目として30日目、不正の
目的のおそれがあれば60日目で、土日と年末年始は後ろへ送ります。報告の要否はこの基盤が判定せず、人が使った事実と
ともに記録します。影響を受けた記録は識別子と版だけを持ち、個人データを写しません。報告と通知は送らず、送った
記録だけを残します。`

const page = ["id", "offset", "limit"]

export default factory.createHandlers(
  zValidator(
    "json",
    z.strictObject({
      help: z.string().optional(),
      data: z.string().min(1).optional(),
      "idempotency-key": z.uuid().optional(),
      incident: z.uuid().optional(),
      status: z.enum(["open", "closed"]).optional(),
      kind: z
        .enum(["leak", "loss", "damage", "unauthorized_access", "mis_sending", "other"])
        .optional(),
      deadline: z.enum(["preliminary", "final", "gdpr"]).optional(),
      within_days: z.coerce.number().int().min(0).max(90).optional(),
      id: z.uuid().optional(),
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
    const { incident, deadline, ...query } = flags
    const root = "/compliance/incidents"
    const path = (resource?: string) =>
      `${root}/${encodeURIComponent(incident ?? "")}${resource ? `/${resource}` : ""}`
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
    const scoped = (...allowed: string[]) => Boolean(incident) && only("incident", ...allowed)
    if (operation === "list" && reads && only(...page, "status", "kind")) {
      return print(await api(root, { query }))
    }
    if (operation === "show" && reads && scoped()) {
      return print(await api(path()))
    }
    if (operation === "save" && writes && names.length === 0) {
      return write(root)
    }
    if (operation === "entries" && reads && scoped("offset", "limit")) {
      return print(await api(path("entries"), { query }))
    }
    if (operation === "append" && writes && scoped()) {
      return write(path("entries"))
    }
    if (operation === "judge" && writes && scoped()) {
      return write(path("judgments"))
    }
    if (operation === "report" && writes && scoped()) {
      return write(path("reports"))
    }
    if (operation === "remind" && reads && deadline && scoped("deadline")) {
      return print(await api(path("reminders"), { method: "POST", json: { deadline } }))
    }
    if (operation === "deadlines" && reads && only("within_days", "offset", "limit")) {
      return print(await api("/compliance/incident-deadlines", { query }))
    }
    throw new UsageError(help)
  },
)
