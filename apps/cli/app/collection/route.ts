import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { factory } from "@/factory"
import { UsageError } from "@/lib/errors"
import { api } from "@/lib/http/client"
import { readJsonObjectFile } from "@/lib/input/read-json-file"

const help = `base collection change|inspect|search --data <file.json>
base collection grants|exceptions --data <file.json> --step-up <token>`
const operation = z.enum(["change", "inspect", "search", "grants", "exceptions"])
export default factory.createHandlers(
  zValidator(
    "json",
    z.strictObject({
      help: z.string().optional(),
      data: z.string().optional(),
      "step-up": z
        .string()
        .regex(/^[0-9a-f]{64}$/)
        .optional(),
    }),
  ),
  async (c) => {
    const input = c.req.valid("json")
    const name = c.req.param("operation")
    if (!name || input.help) {
      return c.text(help)
    }
    const result = operation.safeParse(name)
    if (!result.success || !input.data) {
      throw new UsageError(help)
    }
    const stepUpToken = input["step-up"]
    const sensitive = result.data === "grants" || result.data === "exceptions"
    if (sensitive !== !!stepUpToken) {
      throw new UsageError(help)
    }
    const path = result.data === "change" ? "/app/collections" : "/app/collections/" + result.data
    const json = await readJsonObjectFile(input.data)
    return c.text(JSON.stringify(await api(path, { method: "POST", json, stepUpToken }), null, 2))
  },
)
