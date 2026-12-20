import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { factory } from "@/factory"
import { UsageError } from "@/lib/errors"
import { api } from "@/lib/http/client"
import { readJsonObjectFile } from "@/lib/input/read-json-file"

const help = `base contact list [--person_id <uuid> | --affiliation_id <uuid> | --organization_id <uuid> [--department_id <uuid>]] [--id <uuid> --search <text> --history true --offset <n> --limit <n>]
base contact save --data <contact.json> --idempotency-key <uuid>                       連絡先の記録と訂正

社外の連絡先を、メールアドレス、電話番号、住所ごとに一件ずつ記録します。持ち主は人物、所属、組織、部署の
どれかで、変えられません。宣伝のメールの同意と拒否は日付と根拠とともに記録し、消したり日付を戻したりできません。
読むと連絡先の識別子と版が監査に残り、アドレスと番号は残りません。`

const page = ["id", "search", "history", "offset", "limit"]

export default factory.createHandlers(
  zValidator(
    "json",
    z.strictObject({
      help: z.string().optional(),
      data: z.string().min(1).optional(),
      "idempotency-key": z.uuid().optional(),
      person_id: z.uuid().optional(),
      affiliation_id: z.uuid().optional(),
      organization_id: z.uuid().optional(),
      department_id: z.uuid().optional(),
      id: z.uuid().optional(),
      search: z.string().min(1).max(200).optional(),
      history: z.enum(["true", "false"]).optional(),
      offset: z.coerce.number().int().min(0).optional(),
      limit: z.coerce.number().int().min(1).max(100).optional(),
    }),
  ),
  async (c) => {
    const { data, "idempotency-key": key, help: showHelp, ...query } = c.req.valid("json")
    const operation = c.req.param("operation")
    const names = Object.keys(query)
    const print = (value: unknown) => c.text(JSON.stringify(value, null, 2))
    if (showHelp || operation === undefined) return c.text(help)
    const owners = [query.person_id, query.affiliation_id, query.organization_id].filter(Boolean)
    if (
      operation === "list" &&
      !data &&
      !key &&
      owners.length <= 1 &&
      (query.department_id === undefined || query.organization_id !== undefined) &&
      names.every((name) =>
        [...page, "person_id", "affiliation_id", "organization_id", "department_id"].includes(name),
      )
    )
      return print(await api("/external/contacts", { query }))
    if (operation === "save" && data && key && names.length === 0)
      return print(
        await api("/external/contacts", {
          method: "POST",
          json: await readJsonObjectFile(data),
          idempotencyKey: key,
        }),
      )
    throw new UsageError(help)
  },
)
