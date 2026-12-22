import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { factory } from "@/factory"
import { UsageError } from "@/lib/errors"
import { api } from "@/lib/http/client"
import { readJsonObjectFile } from "@/lib/input/read-json-file"

const help = `base whistleblowing reports [--status received|investigating|closed --kind <kind> --offset <n> --limit <n>]
base whistleblowing show --report <uuid> --step-up <token>                          通報の中身・版・記録・通報者が足した情報
base whistleblowing revise --data <revision.json> --idempotency-key <uuid> --step-up <token>   状態の版を足す
base whistleblowing append --data <entry.json> --idempotency-key <uuid> --step-up <token>      調査の経過・是正の措置・通報者への通知
base whistleblowing access-events --step-up <token> [--report <uuid> --offset <n> --limit <n>] 通報の監査
base whistleblowing exclusions --report <uuid> --step-up <token>                     通報から担当者を外した記録
base whistleblowing exclude --data <exclusion.json> --idempotency-key <uuid> --step-up <token>  担当者を外す・外したことを取り消す
base whistleblowing summary --from-year <yyyy> --to-year <yyyy>                      年度ごとの件数（小さな件数は伏せる）
base whistleblowing designations [--id <uuid> --status <status> --history true --offset <n> --limit <n>]
base whistleblowing designate --data <designation.json> --idempotency-key <uuid> --step-up <token>  指定の案・指定・受諾・解除
base whistleblowing handlers                                                         今の担当者と受け持つ種類
base whistleblowing notices [--id <uuid> --history true --offset <n> --limit <n>]
base whistleblowing notice --data <notice.json> --idempotency-key <uuid>             周知の記録

通報の中身に触れられるのは、指定を受けて本人が受諾した担当者の人の本人のセッションだけです。ロール、権限、管理者、
AI、機械用資格情報では読めず、拒否は通報の監査に残ります。中身の読み取りと書き込み、指定の変更には base step-up で
発行したトークンを --step-up に渡します。通報と相談の受け付けと確認の番号での確認はこのCLIでは行いません。サインインの
資格を持つ道具から送らないよう、導入先が用意する受け付けの画面から送ってください。

通報から外された担当者は、その通報を一覧でも中身でも監査でも読めず、外されたことも自分では取り消せません。自分を
外すと申し出た除外は誰も取り消せません。年度ごとの件数は、下限（既定は5件）より少ない件数と、差から求まる件数を
伏せます。`

const page = ["offset", "limit"]
const REPORT_STATUSES: ReadonlySet<string> = new Set(["received", "investigating", "closed"])

export default factory.createHandlers(
  zValidator(
    "json",
    z.strictObject({
      help: z.string().optional(),
      data: z.string().min(1).optional(),
      "idempotency-key": z.uuid().optional(),
      "step-up": z
        .string()
        .regex(/^[0-9a-f]{64}$/)
        .optional(),
      report: z.uuid().optional(),
      id: z.uuid().optional(),
      status: z
        .enum([
          "received",
          "investigating",
          "closed",
          "proposed",
          "withdrawn",
          "designated",
          "release_proposed",
          "released",
        ])
        .optional(),
      kind: z
        .enum([
          "public_interest",
          "power_harassment",
          "sexual_harassment",
          "maternity_harassment",
          "customer_harassment",
          "other",
        ])
        .optional(),
      history: z.enum(["true", "false"]).optional(),
      "from-year": z.coerce.number().int().min(2000).max(2100).optional(),
      "to-year": z.coerce.number().int().min(2000).max(2100).optional(),
      offset: z.coerce.number().int().min(0).optional(),
      limit: z.coerce.number().int().min(1).max(100).optional(),
    }),
  ),
  async (c) => {
    const {
      data,
      "idempotency-key": key,
      "step-up": stepUp,
      help: showHelp,
      ...query
    } = c.req.valid("json")
    const operation = c.req.param("operation")
    const names = Object.keys(query)
    const only = (...allowed: string[]) => names.every((name) => allowed.includes(name))
    const print = (value: unknown) => c.text(JSON.stringify(value, null, 2))
    if (showHelp || operation === undefined) {
      return c.text(help)
    }
    const root = "/compliance"
    const reads = !data && !key
    const writes = Boolean(data && key) && names.length === 0
    const write = async (path: string, stepUpToken?: string) =>
      print(
        await api(`${root}/${path}`, {
          method: "POST",
          json: await readJsonObjectFile(data!),
          idempotencyKey: key,
          stepUpToken,
        }),
      )
    const status = query.status
    const reportStatus = status === undefined || REPORT_STATUSES.has(status)
    const designationStatus = status === undefined || !REPORT_STATUSES.has(status)
    if (
      operation === "reports" &&
      reads &&
      !stepUp &&
      reportStatus &&
      only(...page, "status", "kind")
    ) {
      return print(await api(`${root}/whistleblowing-reports`, { query }))
    }
    if (operation === "show" && reads && stepUp && query.report && only("report")) {
      return print(
        await api(`${root}/whistleblowing-report-contents`, { query, stepUpToken: stepUp }),
      )
    }
    if (operation === "revise" && writes && stepUp) {
      return write("whistleblowing-report-revisions", stepUp)
    }
    if (operation === "append" && writes && stepUp) {
      return write("whistleblowing-entries", stepUp)
    }
    if (operation === "access-events" && reads && stepUp && only(...page, "report")) {
      return print(
        await api(`${root}/whistleblowing-access-events`, { query, stepUpToken: stepUp }),
      )
    }
    if (
      operation === "designations" &&
      reads &&
      !stepUp &&
      designationStatus &&
      only(...page, "id", "status", "history")
    ) {
      return print(await api(`${root}/whistleblowing-designations`, { query }))
    }
    if (operation === "exclusions" && reads && stepUp && query.report && only("report")) {
      return print(await api(`${root}/whistleblowing-exclusions`, { query, stepUpToken: stepUp }))
    }
    if (operation === "exclude" && writes && stepUp) {
      return write("whistleblowing-exclusions", stepUp)
    }
    if (
      operation === "summary" &&
      reads &&
      !stepUp &&
      query["from-year"] !== undefined &&
      query["to-year"] !== undefined &&
      only("from-year", "to-year")
    ) {
      return print(
        await api(`${root}/whistleblowing-summaries`, {
          query: { from_year: query["from-year"], to_year: query["to-year"] },
        }),
      )
    }
    if (operation === "designate" && writes && stepUp) {
      return write("whistleblowing-designations", stepUp)
    }
    if (operation === "handlers" && reads && !stepUp && names.length === 0) {
      return print(await api(`${root}/whistleblowing-handlers`))
    }
    if (operation === "notices" && reads && !stepUp && only(...page, "id", "history")) {
      return print(await api(`${root}/whistleblowing-notices`, { query }))
    }
    if (operation === "notice" && writes && !stepUp) {
      return write("whistleblowing-notices")
    }
    throw new UsageError(help)
  },
)
