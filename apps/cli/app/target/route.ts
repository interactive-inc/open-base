import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { factory } from "@/factory"
import { UsageError } from "@/lib/errors"
import { api } from "@/lib/http/client"
import { readJsonObjectFile } from "@/lib/input/read-json-file"

const help = `base target list [--id <uuid> --search <text> --history true --scope company|organization|employee --organization_id <uuid> --employee_id <uuid> --active_on <date> --offset <n> --limit <n>]
base target save --data <target.json> --idempotency-key <uuid>   営業目標の登録・変更・取消
base target delete --id <uuid> --expected-revision <n>   目標を全ての版ごと見込みの写しと一緒に削除
base target outlook --target_id <uuid>   会社全体の目標の達成の見通しと写しとの比較
base target probability list [--id <uuid> --search <text> --history true --active_on <date> --offset <n> --limit <n>]
base target probability save --data <probability.json> --idempotency-key <uuid>   期間の段階ごとの確度の定義・改定
base target probability delete --id <uuid> --expected-revision <n>   確度を全ての版ごと削除（写しが使った確度は削除しない）
base target snapshot list [--id <uuid> --target_id <uuid> --search <text> --history true --offset <n> --limit <n>]
base target snapshot save --data <snapshot.json> --idempotency-key <uuid>   見込みの写しを取る
base target snapshot delete --id <uuid> --expected-revision 1   見込みの写しを削除

閲覧の範囲に入る目標だけを扱います。既定の範囲は登録した人、責任者、担当者の目標の本人です。
金額は円の整数、確度は0から100の整数の百分率で書きます。見通しには商談と受注の参照権限が要ります。`

const catalog = ["id", "search", "history", "offset", "limit"]
const resources = {
  target: {
    path: "/commerce/targets",
    filters: [...catalog, "scope", "organization_id", "employee_id", "active_on"],
  },
  probability: { path: "/commerce/targets/probabilities", filters: [...catalog, "active_on"] },
  snapshot: { path: "/commerce/targets/snapshots", filters: [...catalog, "target_id"] },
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
      scope: z.enum(["company", "organization", "employee"]).optional(),
      organization_id: z.uuid().optional(),
      employee_id: z.uuid().optional(),
      active_on: z.iso.date().optional(),
      target_id: z.uuid().optional(),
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
    if (first === "outlook") {
      const { target_id: targetId, ...rest } = query
      if (
        second !== undefined ||
        data ||
        key ||
        expected !== undefined ||
        !targetId ||
        Object.keys(rest).length > 0
      ) {
        throw new UsageError(help)
      }
      return print(await api(`/commerce/targets/${encodeURIComponent(targetId)}/outlook`, {}))
    }
    // `base target list` は目標を、`base target probability list` などは確度と写しを扱う。
    const nested = first === "probability" || first === "snapshot"
    if (!nested && second !== undefined) {
      throw new UsageError(help)
    }
    const target = nested ? resources[first] : resources.target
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
