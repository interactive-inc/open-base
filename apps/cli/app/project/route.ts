import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { factory } from "@/factory"
import { UsageError } from "@/lib/errors"
import { api } from "@/lib/http/client"
import { readJsonObjectFile } from "@/lib/input/read-json-file"

const help = `base project list <project|effort> [--id <uuid> --project-id <uuid> --customer-id <uuid> --search <text> --history true --offset <n> --limit <n>]
base project save --data <record.json> --idempotency-key <uuid>
base project delete <project|effort> --id <uuid> --expected-revision <n>   案件か自分の工数を全ての版ごと削除（工数・工程・作業報告が残る案件は削除しない）`

export default factory.createHandlers(
  zValidator(
    "json",
    z.strictObject({
      help: z.string().optional(),
      data: z.string().min(1).optional(),
      "idempotency-key": z.uuid().optional(),
      "expected-revision": z.coerce.number().int().positive().max(2147483647).optional(),
      "project-id": z.uuid().optional(),
      "customer-id": z.uuid().optional(),
      search: z.string().min(1).max(200).optional(),
      id: z.uuid().optional(),
      history: z.enum(["true", "false"]).optional(),
      offset: z.coerce.number().int().min(0).optional(),
      limit: z.coerce.number().int().min(1).max(100).optional(),
    }),
  ),
  async (c) => {
    const flags = c.req.valid("json")
    const operation = c.req.param("operation")
    const kind = c.req.param("kind")
    const path = "/work/projects"
    if (flags.help || operation === undefined) {
      return c.text(help)
    }
    if (operation === "delete") {
      // 見ていた版を渡し、その間に変わっていればAPIが断る。
      const { id, "expected-revision": expected, ...rest } = flags
      if (
        !z.enum(["project", "effort"]).safeParse(kind).success ||
        id === undefined ||
        expected === undefined ||
        Object.keys(rest).length > 0
      ) {
        throw new UsageError(help)
      }
      return c.text(
        JSON.stringify(
          await api(`${path}/${encodeURIComponent(id)}`, {
            method: "DELETE",
            query: { kind, expected_revision: expected },
          }),
          null,
          2,
        ),
      )
    }
    if (flags["expected-revision"] !== undefined) {
      throw new UsageError(help)
    }
    if (operation === "save" && flags.data && flags["idempotency-key"] && kind === undefined) {
      const json = await readJsonObjectFile(flags.data)
      return c.text(
        JSON.stringify(
          await api(path, {
            method: "POST",
            json,
            idempotencyKey: flags["idempotency-key"],
          }),
          null,
          2,
        ),
      )
    }
    if (operation !== "list" || !z.enum(["project", "effort"]).safeParse(kind).success) {
      throw new UsageError(help)
    }
    return c.text(
      JSON.stringify(
        await api(path, {
          query: {
            kind,
            id: flags.id,
            project_id: flags["project-id"],
            customer_id: flags["customer-id"],
            search: flags.search,
            history: flags.history,
            offset: flags.offset,
            limit: flags.limit,
          },
        }),
        null,
        2,
      ),
    )
  },
)
