import { withRevisionAccess } from "@open-base/core/lib/database/execution-context"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/verify-bearer"
import { projectDeletionGuards } from "@/api/http/project-deletion-guards"
import { ClientProjectChangeValue } from "@open-base/core/work/project/domain/values/client-project-change.value"
import { DeleteClientProject } from "@open-base/core/work/project/application/delete-client-project"
import { ClientProjectRepository } from "@open-base/core/work/project/infrastructure/repositories/client-project.repository"

const params = z.strictObject({ record: z.uuid().lowercase() })
const query = z.strictObject({
  kind: z.enum(ClientProjectChangeValue.recordKinds),
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と操作権限（案件は案件の管理、工数は工数の記録）を検査し、工数は記録した本人のものだけを、読んだ最新の版で全ての版ごと消す。工数、工程、作業報告が指す案件は断り、版と参照を削除と同じバッチで照合して、消したことを監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const { record: id } = c.req.valid("param")
    const { kind, expected_revision } = c.req.valid("query")
    const actor = await c.var.requireEmployedActor(
      kind === "effort" ? "project:record" : "project:write",
    )
    const context = withRevisionAccess(c, actor)
    const clientProjectRepository = new ClientProjectRepository(context)
    const deleteClientProject = new DeleteClientProject(context, {
      clientProjectRepository,
      ...projectDeletionGuards(context),
    })
    const result = await deleteClientProject.execute({ kind, id, expected_revision })
    if (result === "client_project_unavailable") throw new HTTPException(404, { message: result })
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
