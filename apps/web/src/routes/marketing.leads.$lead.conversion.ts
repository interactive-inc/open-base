import { convertLeadToCustomer } from "@/api/http/marketing/convert-lead-to-customer"
import { leadConversionSchema } from "@/api/http/marketing/lead-conversion-input"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"

const params = z.strictObject({ lead: z.uuid().lowercase() })

// @authorization permission - 在籍とリードの変更権限を検査し、関わる組織、人物、所属、連絡先、取引先、商談、キャンペーンの参照権限と、新しく作る記録ごとの変更権限を、何も書く前に全て確かめる
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("json", leadConversionSchema),
  async (c) => {
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const result = await convertLeadToCustomer(c, {
      id: c.req.valid("param").lead,
      key: key.data,
      conversion: c.req.valid("json"),
    })
    return c.json(result)
  },
)
