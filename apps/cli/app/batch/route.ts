import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { createClient } from "@/lib/http/hc-client"
import { factory } from "@/factory"

export const help = `base batch — バッチ状況を表示`

export default factory.createHandlers(
  zValidator("json", z.object({ help: z.string().optional() })),
  async (c) => {
    if (c.req.valid("json").help) {
      return c.text(help)
    }

    const client = await createClient()

    const response = await client.system["batch-jobs"].$get({ query: {} })

    const rows = await response.json()

    return c.json(rows)
  },
)
