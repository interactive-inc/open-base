import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { factory } from "@/api/http/factory"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { ListAssignablePrincipals } from "@open-base/core/system/identity/interface/queries/list-assignable-principals"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import { UnavailableError } from "@open-base/core/lib/errors"

const querySchema = z.strictObject({
  id: z.uuid().lowercase().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
})

// @authorization permission - 問い合わせの参照と変更ができる在籍者に割り当て候補だけを返す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("inquiry:read", "inquiry:write")
    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const listCandidates = new ListAssignablePrincipals(context)
    const candidates = await listCandidates.execute(query)
    const accounts = candidates.filter((row) => row.kind === "human").map((row) => row.account_id)
    const employees = accounts.length
      ? await new CompanyEmployeeDirectory(context).findForAccountIds(accounts)
      : []
    if (employees instanceof Error) {
      throw new UnavailableError("employee_directory_unavailable", undefined, { cause: employees })
    }
    const names = new Map(employees.map((row) => [row.accountId, row.employee.officialName]))
    const data = candidates.map((row) => {
      const name = row.kind === "human" ? names.get(row.account_id) : row.agent_name
      return {
        id: row.id,
        kind: row.kind,
        name: name && !name.includes("@") ? name : null,
        active: row.active === 1,
      }
    })
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)
