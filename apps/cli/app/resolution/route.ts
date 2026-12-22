import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { factory } from "@/factory"
import { UsageError } from "@/lib/errors"
import { api } from "@/lib/http/client"
import { readJsonObjectFile } from "@/lib/input/read-json-file"

const help = `base resolution meetings [--body shareholders|board --status scheduled|held|cancelled --offset <n> --limit <n>]
base resolution meeting --meeting <uuid>                                               会議の版・議題の結果・議事録・署名・備置きの最後の日
base resolution meeting-save --data <meeting.json> --idempotency-key <uuid>            会議の登録と新しい版
base resolution result --meeting <uuid> --data <result.json> --idempotency-key <uuid>  議題の結果（人のセッションだけ）
base resolution minutes --meeting <uuid> --data <minutes.json> --idempotency-key <uuid> 議事録の下書き、確定（人のセッションだけ）、訂正
base resolution sign --meeting <uuid> --data <signature.json> --idempotency-key <uuid> 議事録の署名と外で検証した結果
base resolution written [--body shareholders|board --offset <n> --limit <n>]           決議の省略の提案の最新の版
base resolution written-show --written <uuid>                                          提案の版・意思表示・決議の日時
base resolution written-save --data <proposal.json> --idempotency-key <uuid>           提案の登録、新しい版、取り下げ
base resolution consent --written <uuid> --data <consent.json> --idempotency-key <uuid> 同意か監査役の異議（人のセッションだけ）
base resolution articles                                                               決議の省略に関する定款の定めの版
base resolution articles-save --data <articles.json> --idempotency-key <uuid>          定款の定めの新しい版
base resolution inspections [--id <uuid> --status received|complied|refused --history true --offset <n> --limit <n>]
base resolution inspection --data <inspection.json> --idempotency-key <uuid>           閲覧と謄写の請求と対応（拒むのは人のセッションだけ）

出席する取締役、監査役、会計参与はCompanyの役員等の任期（officer_id）、株主は株主名簿の記載を指し、会議の日の
版で固定します。従業員でない社外取締役と社外監査役も任期で出席し、署名し、同意します。再任の日に同じ人の前の
任期と後の任期を重ねて指すことはできません。確定した
議事録は変えず、訂正は理由を付けた新しい下書きにします。取締役会の議事録は、出席した取締役と監査役の全員の
検証できた署名がそろうまで確定しません。この基盤は署名も検証もしません。決議の省略は対象者の全員の同意で決議
とし、最後の同意が届いた日時を決議の日時にします。決議が有効か、閲覧の請求を拒むかは判定しません。`

const page = ["offset", "limit"]

export default factory.createHandlers(
  zValidator(
    "json",
    z.strictObject({
      help: z.string().optional(),
      data: z.string().min(1).optional(),
      "idempotency-key": z.uuid().optional(),
      meeting: z.uuid().optional(),
      written: z.uuid().optional(),
      id: z.uuid().optional(),
      body: z.enum(["shareholders", "board"]).optional(),
      status: z
        .enum(["scheduled", "held", "cancelled", "received", "complied", "refused"])
        .optional(),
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
    const { meeting, written, ...query } = flags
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
    const meetingPath = (resource?: string) =>
      `${root}/meetings/${encodeURIComponent(meeting ?? "")}${resource ? `/${resource}` : ""}`
    const writtenPath = (resource?: string) =>
      `${root}/written-resolutions/${encodeURIComponent(written ?? "")}${resource ? `/${resource}` : ""}`
    const meetingStatus = ["scheduled", "held", "cancelled"]
    if (
      operation === "meetings" &&
      reads &&
      only(...page, "body", "status") &&
      (query.status === undefined || meetingStatus.includes(query.status))
    ) {
      return print(await api(`${root}/meetings`, { query }))
    }
    if (operation === "meeting" && reads && meeting && only("meeting")) {
      return print(await api(meetingPath()))
    }
    if (operation === "meeting-save" && writes && names.length === 0) {
      return write(`${root}/meetings`)
    }
    if (operation === "result" && writes && meeting && only("meeting")) {
      return write(meetingPath("resolutions"))
    }
    if (operation === "minutes" && writes && meeting && only("meeting")) {
      return write(meetingPath("minutes"))
    }
    if (operation === "sign" && writes && meeting && only("meeting")) {
      return write(meetingPath("signatures"))
    }
    if (operation === "written" && reads && only(...page, "body")) {
      return print(await api(`${root}/written-resolutions`, { query }))
    }
    if (operation === "written-show" && reads && written && only("written")) {
      return print(await api(writtenPath()))
    }
    if (operation === "written-save" && writes && names.length === 0) {
      return write(`${root}/written-resolutions`)
    }
    if (operation === "consent" && writes && written && only("written")) {
      return write(writtenPath("consents"))
    }
    if (operation === "articles" && reads && names.length === 0) {
      return print(await api(`${root}/resolution-articles`))
    }
    if (operation === "articles-save" && writes && names.length === 0) {
      return write(`${root}/resolution-articles`)
    }
    if (
      operation === "inspections" &&
      reads &&
      only(...page, "id", "status", "history") &&
      (query.status === undefined || !meetingStatus.includes(query.status))
    ) {
      return print(await api(`${root}/resolution-inspections`, { query }))
    }
    if (operation === "inspection" && writes && names.length === 0) {
      return write(`${root}/resolution-inspections`)
    }
    throw new UsageError(help)
  },
)
