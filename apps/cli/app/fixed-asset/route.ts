import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { factory } from "@/factory"
import { UsageError } from "@/lib/errors"
import { api } from "@/lib/http/client"
import { readJsonObjectFile } from "@/lib/input/read-json-file"

const help = `base fixed-asset asset list [--id <uuid> --search <text> --history true --status pending|in_service|disposed|sold|withdrawn --method <method> --organization_unit_id <uuid> --municipality <text> --offset <n> --limit <n>]
base fixed-asset asset save --data <asset.json> --idempotency-key <uuid>   固定資産の登録・訂正・除却と売却
base fixed-asset run list [--id <uuid> --search <text> --through_month <yyyy-mm> --fiscal_year_starts_on <date> --offset <n> --limit <n>]
base fixed-asset run save --data <run.json> --idempotency-key <uuid>   期間の償却の記録
base fixed-asset schedule --asset_id <uuid> [--starts_on <date> --ends_on <date> --years <n>]   償却の記録と予定
base fixed-asset property-tax --year <yyyy>   1月1日に持っていた資産を市町村ごとに並べた償却資産の申告の材料

金額は円の整数で、耐用年数と処理の区分は利用者が判断します。基準以上の登録、償却の計算に依る訂正、除却と売却は、
一覧の approval_payload を申請し、申請の版を記録した人以外の承認を受けた申請番号で記録します。
期間の償却と除却の記録には仕訳の参照権限が要り、仕訳の期間を締めた月には記録しません。`

const resources: Readonly<Record<string, string | undefined>> = {
  asset: "/accounting/fixed-assets",
  run: "/accounting/fixed-assets/runs",
}
const catalog = ["id", "search", "offset", "limit"]
const filters: Readonly<Record<string, readonly string[]>> = {
  asset: [...catalog, "history", "status", "method", "organization_unit_id", "municipality"],
  run: [...catalog, "through_month", "fiscal_year_starts_on"],
}
const month = /^(19|2\d)\d{2}-(0[1-9]|1[0-2])$/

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
      status: z.enum(["pending", "in_service", "disposed", "sold", "withdrawn"]).optional(),
      method: z
        .enum(["straight_line", "declining_balance", "lump_sum", "immediate", "immediate_sme"])
        .optional(),
      organization_unit_id: z.uuid().optional(),
      municipality: z.string().min(1).max(100).optional(),
      through_month: z.string().regex(month).optional(),
      fiscal_year_starts_on: z.iso.date().optional(),
      asset_id: z.uuid().optional(),
      starts_on: z.iso.date().optional(),
      ends_on: z.iso.date().optional(),
      years: z.coerce.number().int().min(1).max(100).optional(),
      year: z.coerce.number().int().min(1990).max(2999).optional(),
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
    if (resource === "schedule" && operation === undefined && !data && !key) {
      const { asset_id: assetId, starts_on, ends_on, years, ...rest } = query
      if (!assetId || Object.keys(rest).length > 0) {
        throw new UsageError(help)
      }
      return print(
        await api(`/accounting/fixed-assets/${encodeURIComponent(assetId)}/schedule`, {
          query: { starts_on, ends_on, years },
        }),
      )
    }
    if (resource === "property-tax" && operation === undefined && !data && !key) {
      const { year, ...rest } = query
      if (year === undefined || Object.keys(rest).length > 0) {
        throw new UsageError(help)
      }
      return print(await api("/accounting/fixed-assets/property-tax", { query: { year } }))
    }
    const path = resources[resource]
    const listed = names.every((name) => filters[resource]?.includes(name))
    if (path && operation === "list" && !data && !key && listed) {
      return print(await api(path, { query }))
    }
    if (path && operation === "save" && data && key && names.length === 0) {
      return print(
        await api(path, {
          method: "POST",
          json: await readJsonObjectFile(data),
          idempotencyKey: key,
        }),
      )
    }
    throw new UsageError(help)
  },
)
