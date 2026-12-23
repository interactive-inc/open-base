import { objectiveInputSchema } from "@/api/http/goal/objective-input"
import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { ReadOrganizationUnits } from "@open-base/core/company/organization/interface/queries/read-organization-units"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { RecordObjective } from "@open-base/core/goal/objective/application/record-objective"
import { ObjectiveRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective.repository"

const querySchema = catalogQuerySchema.safeExtend({
  organization_id: z.uuid().lowercase().optional(),
  parent_id: z.uuid().lowercase().optional(),
  active_on: z.iso.date().optional(),
})

// @authorization permission - 在籍と目標の参照権限を検査し、登録した人、責任者、明示した閲覧者、範囲に含めた担当の組織を主務とする人の目標だけを返す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("objective:read")
    const today = c.var.businessDateOf(actor.now.toISOString())
    const viewer = await c.var.employees.primaryAssignmentOn(actor.employeeId, today)

    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const objectiveRepository = new ObjectiveRepository(context)
    const data = await objectiveRepository.list(query, viewer)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と目標の変更権限を検査し、変更は登録した人か今の責任者に限り、担当の組織、責任者、閲覧者の今日の状態と、上位の目標の閲覧を確かめ、上位の目標の版を同じバッチで照合する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", objectiveInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("objective:write", "objective:read")
    const today = c.var.businessDateOf(actor.now.toISOString())
    const viewer = await c.var.employees.primaryAssignmentOn(actor.employeeId, today)

    const isOrganizationActive = await new ReadOrganizationUnits(c).isActiveOn(
      command.organization_id,
      today,
    )
    const activeEmployeeIds = await c.var.employees.activeOn(
      [...new Set([command.owner_id, ...(command.visibility?.viewer_ids ?? [])])],
      today,
    )
    const context = withRevisionAccess(c, actor)
    const objectivesRepository = new ObjectiveRepository(context)
    const recordObjective = new RecordObjective(context, { objectivesRepository })
    const result = await recordObjective.execute({
      ...command,
      viewer,
      isOrganizationActive,
      activeEmployeeIds,
      key: key.data,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
