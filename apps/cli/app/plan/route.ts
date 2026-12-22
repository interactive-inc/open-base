import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { factory } from "@/factory"
import { UsageError } from "@/lib/errors"
import { api } from "@/lib/http/client"
import { readJsonObjectFile } from "@/lib/input/read-json-file"

const help = `base plan phase list [--id <uuid> --project_id <uuid> --parent_id <uuid> --search <text> --history true --offset <n> --limit <n>]
base plan phase save --data <phase.json> --idempotency-key <uuid>   工程と節目の登録・変更・取消
base plan phase delete --id <uuid> --expected-revision <n>   工程を全ての版ごと削除（子・後の工程・作業報告が残る工程は削除しない）
base plan impact --phase_id <uuid>   工程が遅れたときに影響を受ける工程
base plan report list [--id <uuid> --project_id <uuid> --phase_id <uuid> --reporter_id <uuid> --from <date> --to <date> --search <text> --history true --offset <n> --limit <n>]
base plan report save --data <report.json> --idempotency-key <uuid>   作業報告の記録・訂正（別の工程への移動を含む）・取消
base plan report delete --id <uuid> --expected-revision <n>   自分の作業報告を全ての版ごと削除

完了か取消になった案件には書き込めません。依存は循環させられません。
作業報告の時間は分の整数で、案件の工数にも勤務時間にもなりません。`

const catalog = ["id", "search", "history", "offset", "limit"]
const resources = {
  phase: { path: "/work/plans/phases", filters: [...catalog, "project_id", "parent_id"] },
  report: {
    path: "/work/plans/reports",
    filters: [...catalog, "project_id", "phase_id", "reporter_id", "from", "to"],
  },
} as const satisfies Record<string, { path: string; filters: readonly string[] }>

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
      offset: z.coerce.number().int().min(0).optional(),
      limit: z.coerce.number().int().min(1).max(100).optional(),
      project_id: z.uuid().optional(),
      parent_id: z.uuid().optional(),
      phase_id: z.uuid().optional(),
      reporter_id: z.uuid().optional(),
      from: z.iso.date().optional(),
      to: z.iso.date().optional(),
    }),
  ),
  async (c) => {
    const {
      data,
      "idempotency-key": key,
      "expected-revision": expected,
      help: showHelp,
      ...query
    } = c.req.valid("json")
    const first = c.req.param("resource")
    const operation = c.req.param("operation")
    const names = Object.keys(query)
    const print = (value: unknown) => c.text(JSON.stringify(value, null, 2))
    if (showHelp || first === undefined) {
      return c.text(help)
    }
    if (first === "impact") {
      const { phase_id: phaseId, ...rest } = query
      if (
        operation !== undefined ||
        data ||
        key ||
        expected !== undefined ||
        !phaseId ||
        Object.keys(rest).length > 0
      ) {
        throw new UsageError(help)
      }
      return print(await api(`/work/plans/phases/${encodeURIComponent(phaseId)}/impact`, {}))
    }
    if (first !== "phase" && first !== "report") {
      throw new UsageError(help)
    }
    const target = resources[first]
    const filters: readonly string[] = target.filters
    if (operation === "delete") {
      // 見ていた版を渡し、その間に変わっていればAPIが断る。
      const { id, ...rest } = query
      if (
        data ||
        key ||
        id === undefined ||
        expected === undefined ||
        Object.keys(rest).length > 0
      ) {
        throw new UsageError(help)
      }
      return print(
        await api(`${target.path}/${encodeURIComponent(id)}`, {
          method: "DELETE",
          query: { expected_revision: expected },
        }),
      )
    }
    if (expected !== undefined) {
      throw new UsageError(help)
    }
    if (operation === "list" && !data && !key && names.every((name) => filters.includes(name))) {
      return print(await api(target.path, { query }))
    }
    if (operation === "save" && data && key && names.length === 0) {
      return print(
        await api(target.path, {
          method: "POST",
          json: await readJsonObjectFile(data),
          idempotencyKey: key,
        }),
      )
    }
    throw new UsageError(help)
  },
)
