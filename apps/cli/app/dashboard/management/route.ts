import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { createClient } from "@/lib/http/hc-client"
import { factory } from "@/factory"

export const help = `base dashboard management   経営ダッシュボードの横断集計（要 management_dashboard:view）`

export default factory.createHandlers(
  zValidator("json", z.object({ help: z.string().optional() })),
  async (c) => {
    if (c.req.valid("json").help) {
      return c.text(help)
    }

    const client = await createClient()

    const response = await client["company"]["dashboard"].management.$get()

    const summary = await response.json()

    return c.json(summary)
  },
)
