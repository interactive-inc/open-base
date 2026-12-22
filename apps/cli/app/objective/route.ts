import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { factory } from "@/factory"
import { UsageError } from "@/lib/errors"
import { api } from "@/lib/http/client"
import { readJsonObjectFile } from "@/lib/input/read-json-file"

const help = `base objective list [--id <uuid> --search <text> --history true --organization_id <uuid> --parent_id <uuid> --active_on <date> --offset <n> --limit <n>]
base objective save --data <objective.json> --idempotency-key <uuid>   会社と組織の目標の登録・変更・閉じる・取消
base objective delete --id <uuid> --expected-revision <n>   目標を全ての版ごと削除（上位に置く目標・指標・実績値・他の業務からの参照が残る目標は削除しない）
base objective indicator list [--id <uuid> --objective_id <uuid> --search <text> --history true --offset <n> --limit <n>]
base objective indicator save --data <indicator.json> --idempotency-key <uuid>   指標の定義・改定・廃止
base objective indicator delete --id <uuid> --expected-revision <n>   指標を全ての版ごと削除（実績値が残る指標は削除しない）
base objective measurement list [--id <uuid> --objective_id <uuid> --indicator_id <uuid> --from <date> --to <date> --history true --offset <n> --limit <n>]
base objective measurement save --data <measurement.json> --idempotency-key <uuid>   実績値の記録・訂正・取消
base objective measurement delete --id <uuid> --expected-revision <n>   実績値を全ての版ごと削除

閲覧の範囲に入る目標だけを扱います。既定の範囲は登録した人と責任者だけです。
目標値と実績値は、指標の桁数と同じ小数点以下の桁数の十進の文字列で書きます。`

const catalog = ["id", "search", "history", "offset", "limit"]
const resources = {
  objective: {
    path: "/goal/objectives",
    filters: [...catalog, "organization_id", "parent_id", "active_on"],
  },
  indicator: { path: "/goal/objectives/indicators", filters: [...catalog, "objective_id"] },
  measurement: {
    path: "/goal/objectives/measurements",
    filters: [...catalog, "objective_id", "indicator_id", "from", "to"],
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
      organization_id: z.uuid().optional(),
      parent_id: z.uuid().optional(),
      active_on: z.iso.date().optional(),
      objective_id: z.uuid().optional(),
      indicator_id: z.uuid().optional(),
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
    const second = c.req.param("operation")
    const names = Object.keys(query)
    const print = (value: unknown) => c.text(JSON.stringify(value, null, 2))
    if (showHelp || first === undefined) {
      return c.text(help)
    }
    // `base objective list` は目標を、`base objective indicator list` などは指標と実績値を扱う。
    const nested = first === "indicator" || first === "measurement"
    if (!nested && second !== undefined) {
      throw new UsageError(help)
    }
    const target = nested ? resources[first] : resources.objective
    const operation = nested ? second : first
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
