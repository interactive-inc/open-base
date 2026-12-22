import { z } from "zod"
import { zValidator } from "@hono/zod-validator"
import { createClient } from "@/lib/http/hc-client"
import { factory } from "@/factory"

export const help = `base departments list — 部署ノード一覧`

export default factory.createHandlers(
  zValidator("json", z.object({ help: z.string().optional() })),
  async (c) => {
    const query = c.req.valid("json")

    if (query.help) {
      return c.text(help)
    }

    const client = await createClient()

    const response = await client.company["organization-units"].$get()

    const departments = await response.json()

    return c.json(departments)
  },
)
