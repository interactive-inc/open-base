import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { factory } from "@/factory"
import { UsageError } from "@/lib/errors"
import { api } from "@/lib/http/client"
import { readJsonObjectFile } from "@/lib/input/read-json-file"

const help = `base tax profile list [--id <uuid> --search <text> --history true --offset <n> --limit <n>]
base tax profile save --data <profile.json> --idempotency-key <uuid>   自社か取引先の登録情報の版を足す
base tax calculate --data <invoice.json>     一枚の請求書の税率ごとの対価と税額を計算する（保存しない）
base tax deduction --data <purchase.json>    一つの仕入の控除できる割合を示す（保存しない）
base tax rules [--on <date> --period_starts_on <date>]   税率と経過措置の規則の版`

const profiles = "/accounting/taxes/profiles"
const listing = ["id", "search", "history", "offset", "limit"]
const computations: Readonly<Record<string, string | undefined>> = {
  calculate: "/accounting/taxes/calculations",
  deduction: "/accounting/taxes/deductions",
}

export default factory.createHandlers(
  zValidator(
    "json",
    z.strictObject({
      help: z.string().optional(),
      data: z.string().min(1).optional(),
      "idempotency-key": z.uuid().optional(),
      id: z.uuid().optional(),
      search: z.string().min(1).max(200).optional(),
      history: z.enum(["true", "false"]).optional(),
      offset: z.coerce.number().int().min(0).optional(),
      limit: z.coerce.number().int().min(1).max(100).optional(),
      on: z.iso.date().optional(),
      period_starts_on: z.iso.date().optional(),
    }),
  ),
  async (c) => {
    const { data, "idempotency-key": key, help: showHelp, ...query } = c.req.valid("json")
    const resource = c.req.param("resource")
    const operation = c.req.param("operation")
    const names = Object.keys(query)
    const print = (value: unknown) => c.text(JSON.stringify(value, null, 2))
    if (showHelp || resource === undefined) {
      return c.text(help)
    }
    const listed = names.every((name) => listing.includes(name))
    if (resource === "profile" && operation === "list" && !data && !key && listed) {
      return print(await api(profiles, { query }))
    }
    if (resource === "profile" && operation === "save" && data && key && names.length === 0) {
      return print(
        await api(profiles, {
          method: "POST",
          json: await readJsonObjectFile(data),
          idempotencyKey: key,
        }),
      )
    }
    const compute = computations[resource]
    if (compute && operation === undefined && data && !key && names.length === 0) {
      return print(
        await api(compute, {
          method: "POST",
          json: await readJsonObjectFile(data),
        }),
      )
    }
    const rules = names.every((name) => name === "on" || name === "period_starts_on")
    if (resource === "rules" && operation === undefined && !data && !key && rules) {
      return print(await api("/accounting/taxes/rules", { query }))
    }
    throw new UsageError(help)
  },
)
