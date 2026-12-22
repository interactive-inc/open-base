import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { factory } from "@/factory"
import { UsageError } from "@/lib/errors"
import { api } from "@/lib/http/client"
import { readJsonObjectFile } from "@/lib/input/read-json-file"

const help = `base recruitment posting list [--id <uuid> --search <text> --history true --offset <n> --limit <n>]
base recruitment posting save --data <posting.json> --idempotency-key <uuid>
base recruitment application list [--id <uuid> --search <text> --history true --offset <n> --limit <n>]
base recruitment application save --data <application.json> --idempotency-key <uuid>
base recruitment erasure list [--due_by <date> --offset <n> --limit <n>]
base recruitment erasure execute --data <erasure.json> --idempotency-key <uuid>   候補者と全ての応募を消去する`

const paths = {
  posting: "/talent/recruitments/postings",
  application: "/talent/recruitments/applications",
  erasure: "/talent/recruitments/erasures",
} as const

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
      due_by: z.iso.date().optional(),
      offset: z.coerce.number().int().min(0).optional(),
      limit: z.coerce.number().int().min(1).max(100).optional(),
    }),
  ),
  async (c) => {
    const { data, "idempotency-key": key, help: showHelp, ...query } = c.req.valid("json")
    const resource = c.req.param("resource")
    const operation = c.req.param("operation")
    if (showHelp || resource === undefined) {
      return c.text(help)
    }
    if (resource !== "posting" && resource !== "application" && resource !== "erasure") {
      throw new UsageError(help)
    }
    const path = paths[resource]
    const listing =
      resource === "erasure"
        ? ["due_by", "offset", "limit"]
        : ["id", "search", "history", "offset", "limit"]
    if (
      operation === "list" &&
      data === undefined &&
      key === undefined &&
      Object.keys(query).every((name) => listing.includes(name))
    ) {
      return c.text(JSON.stringify(await api(path, { query }), null, 2))
    }
    const write = resource === "erasure" ? "execute" : "save"
    if (operation === write && data && key && Object.keys(query).length === 0) {
      const json = await readJsonObjectFile(data)
      return c.text(
        JSON.stringify(await api(path, { method: "POST", json, idempotencyKey: key }), null, 2),
      )
    }
    throw new UsageError(help)
  },
)
