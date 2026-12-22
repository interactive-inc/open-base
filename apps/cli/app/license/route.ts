import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { factory } from "@/factory"
import { UsageError } from "@/lib/errors"
import { api } from "@/lib/http/client"
import { readJsonObjectFile } from "@/lib/input/read-json-file"

const help = `base license list [--id <uuid> --search <text> --history true --renews_by <date> --offset <n> --limit <n>]
base license save --data <license.json> --idempotency-key <uuid>   ソフトウェアの契約の登録・変更・終了
base license delete --id <uuid> --expected-revision <n>   契約を全ての版ごと削除（割当が残る契約は削除しない）
base license assignment list [--id <uuid> --license_id <uuid> --employee_id <uuid> --active true --as_of <date> --history true --offset <n> --limit <n>]
base license assignment save --data <assignment.json> --idempotency-key <uuid>   従業員への割当と回収
base license assignment delete --id <uuid> --expected-revision <n>   割当を回収の版も含めて全ての版ごと削除

席数を超える割当と、同じ従業員への二つ目の割当は拒否します。
在籍していない従業員の割当は一覧の holder_employment で分かり、自動では回収しません。
外部のサービスのアカウントは作らず、止めません。`

const catalog = ["id", "search", "history", "offset", "limit"]
const resources = {
  license: { path: "/asset/licenses", filters: [...catalog, "renews_by"] },
  assignment: {
    path: "/asset/licenses/assignments",
    filters: [...catalog, "license_id", "employee_id", "active", "as_of"],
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
      renews_by: z.iso.date().optional(),
      license_id: z.uuid().optional(),
      employee_id: z.uuid().optional(),
      active: z.enum(["true", "false"]).optional(),
      as_of: z.iso.date().optional(),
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
    // `base license list` は契約を、`base license assignment list` は割当を扱う。
    const assignment = first === "assignment"
    if (!assignment && second !== undefined) {
      throw new UsageError(help)
    }
    const target = assignment ? resources.assignment : resources.license
    const operation = assignment ? second : first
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
