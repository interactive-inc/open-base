import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { readApprovalLines } from "@/api/http/accounting/read-approval-lines"

const positive = z.coerce.number().int().min(1).max(2147483647)

// @authorization service - 在籍する本人が指定の版と本文が一致する申請を判断する人か確かめ、閲覧を監査に残して明細だけを返す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("param", z.strictObject({ entry: z.uuid().lowercase(), revision: positive })),
  zValidator("query", z.strictObject({ application_number: positive })),
  async (c) => {
    const params = c.req.valid("param")
    const result = await readApprovalLines(c, {
      kind: "journal_entry",
      id: params.entry,
      revision: params.revision,
      applicationNumber: c.req.valid("query").application_number,
    })
    return c.json(result)
  },
)
