import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { projectHandoverInputSchema } from "@/api/http/work/project-handover-input"
import { toHttpException } from "@/lib/to-http-exception"
import { z } from "zod"
import { HTTPException } from "hono/http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { ApplicationError } from "@open-base/core/lib/errors"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import { HandOverClientProject } from "@open-base/core/delivery/project/application/hand-over-client-project"
import { ReadProjectHandovers } from "@open-base/core/delivery/project/interface/queries/read-project-handovers"
import { ClientProjectRepository } from "@open-base/core/delivery/project/infrastructure/repositories/client-project.repository"

// @authorization permission - 案件を管理できる再認証した管理者本人に限り、退職した責任者の限定案件の識別子と版を監査付きで照会し、後任へ引き継ぐ
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", projectHandoverInputSchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("system:admin", "project:write", "project:read")
    const context = withRevisionAccess(c, actor)
    const command = c.req.valid("json")
    const today = c.var.businessDateOf(actor.now.toISOString())
    const directory = new CompanyEmployeeDirectory(context)
    const owner = await directory.findById(
      WorkforceIdValue.restore("employee", command.owner_employee_id),
      today,
    )
    if (owner instanceof Error) {
      throw new HTTPException(503, { message: "employee_directory_unavailable" })
    }
    const isOwnerRetired = owner?.employment?.status === "TERMINATED"
    if (command.action === "list") {
      const candidates = await new ReadProjectHandovers(context).execute({
        ...command,
        isOwnerRetired,
      })
      if (candidates instanceof ApplicationError) {
        throw toHttpException(candidates)
      }
      return c.json(candidates)
    }
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const clientProjectRepository = new ClientProjectRepository(context)
    const transfer = new HandOverClientProject(context, { clientProjectRepository })
    const result = await transfer.execute({
      ...command,
      key: key.data,
      isOwnerRetired,
      isSuccessorActive: await c.var.employees.allActiveOn([command.successor_employee_id], today),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
