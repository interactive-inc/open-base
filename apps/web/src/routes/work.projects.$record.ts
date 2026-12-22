import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { IsProjectReferencedByPlans } from "@open-base/core/work/plan/interface/queries/is-project-referenced-by-plans"
import { ClientProjectChangeValue } from "@open-base/core/work/project/domain/values/client-project-change.value"
import { DeleteClientProject } from "@open-base/core/work/project/application/delete-client-project"
import { ClientProjectRepository } from "@open-base/core/work/project/infrastructure/repositories/client-project.repository"

const params = z.strictObject({ record: z.uuid().lowercase() })
const query = z.strictObject({
  kind: z.enum(ClientProjectChangeValue.recordKinds),
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と操作権限（案件は案件の管理、工数は工数の記録）を検査し、誰の工数でも、読んだ最新の版で全ての版ごと消す。工数、工程、作業報告が指す案件は断り、版を削除と同じバッチで照合する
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
    const deleteClientProject = new DeleteClientProject(context, { clientProjectRepository })
    const result = await deleteClientProject.execute({
      kind,
      id,
      expected_revision,
      isReferenced: await new IsProjectReferencedByPlans(context).execute({ projectId: id }),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
