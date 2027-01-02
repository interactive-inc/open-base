import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { ReadOrganizationUnits } from "@open-base/core/company/organization/interface/queries/read-organization-units"
import { IsObjectiveVisible } from "@open-base/core/goal/objective/interface/queries/is-objective-visible"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { targetInputSchema } from "@/api/http/commerce/target-input"
import { RecordTarget } from "@open-base/core/commerce/target/application/record-target"
import { TargetRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target.repository"
import { ReadTargetAllocation } from "@open-base/core/commerce/target/interface/queries/read-target-allocation"

const querySchema = z.union([
  z.strictObject({
    id: z.uuid().lowercase(),
    allocation_ids: z
      .string()
      .max(3700)
      .transform((raw) => raw.split(","))
      .pipe(z.array(z.uuid().lowercase()).min(1).max(99)),
  }),
  catalogQuerySchema.safeExtend({
    scope: z.enum(["company", "organization", "employee"]).optional(),
    organization_id: z.uuid().lowercase().optional(),
    employee_id: z
      .string()
      .regex(/^\S{1,128}$/)
      .optional(),
    active_on: z.iso.date().optional(),
  }),
])

// @authorization permission - 在籍と営業目標の参照権限を検査し、登録した人、責任者、明示した閲覧者、担当者の目標の本人の目標だけを返す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("target:read")
    c.var.businessDateOf(actor.now.toISOString())
    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    if ("allocation_ids" in query) {
      const result = await new ReadTargetAllocation(context).execute({
        companyId: query.id,
        employeeId: actor.employeeId,
        allocations: query.allocation_ids,
      })
      if (result instanceof ApplicationError) {
        throw toHttpException(result)
      }
      return c.json(result)
    }
    const targetRepository = new TargetRepository(context)
    const data = await targetRepository.list(query, actor.employeeId)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と営業目標の変更権限を検査し、変更は登録した人か今の責任者に限り、対象の組織か担当者、責任者、閲覧者の今日の状態と、結び付ける会社目標の閲覧を確かめる
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", targetInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("target:write", "target:read")
    const today = c.var.businessDateOf(actor.now.toISOString())
    const objective = command.action === "cancel" ? null : (command.objective ?? null)
    if (objective) {
      requireReadableFeature(c, actor, {
        key: "objective",
        message: "objective_reference_forbidden",
      })
    }
    const context = withRevisionAccess(c, actor)
    const targetRepository = new TargetRepository(context)
    const recordTarget = new RecordTarget(context, {
      targetRepository,
    })
    const recorder = await c.var.employees.primaryAssignmentOn(actor.employeeId, today)
    const result = await recordTarget.execute({
      ...command,
      key: key.data,
      employeeId: actor.employeeId,
      isOrganizationActive:
        command.scope.kind === "organization" &&
        (await new ReadOrganizationUnits(c).isActiveOn(command.scope.organization_id, today)),
      activeEmployeeIds: await c.var.employees.activeOn(
        [
          ...new Set([
            command.owner_id,
            ...(command.visibility?.viewer_ids ?? []),
            ...(command.scope.kind === "employee" ? [command.scope.employee_id] : []),
          ]),
        ],
        today,
      ),
      isObjectiveVisible:
        objective !== null &&
        (await new IsObjectiveVisible(context).execute({
          reference: objective,
          viewer: {
            employeeId: actor.employeeId,
            organizationUnitId: recorder.organizationUnitId,
          },
        })),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
