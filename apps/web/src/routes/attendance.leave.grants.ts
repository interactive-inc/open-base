import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { LeaveGrantRepository } from "@open-base/core/attendance/leave/infrastructure/repositories/leave-grant.repository"
import { RecordLeaveGrant } from "@open-base/core/attendance/leave/application/record-leave-grant"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { leaveGrantInputSchema } from "@/api/http/attendance/leave-grant-input"

const querySchema = z
  .strictObject({
    employee_id: z
      .string()
      .regex(/^\S{1,128}$/)
      .optional(),
    id: z.uuid().lowercase().optional(),
    on: z.iso.date().optional(),
    history: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    offset: z.coerce.number().int().nonnegative().default(0),
    limit: z.coerce.number().int().positive().max(100).default(50),
  })
  .refine((query) => !query.history || (!!query.id && !query.on))

// @authorization permission - 本人は在籍と休暇の参照権限、他の従業員の付与履歴と残高の参照には組織管理と休暇管理も求める
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const query = c.req.valid("query")
    const actor =
      query.employee_id && query.employee_id !== c.var.session?.employeeId
        ? await c.var.requireEmployedActor("org:manage", "leave:read", "leave:write")
        : await c.var.requireEmployedActor("leave:read")
    const context = withRevisionAccess(c, actor)
    const repository = new LeaveGrantRepository(context)
    const data = await repository.list({
      ...query,
      employeeId: query.employee_id ?? actor.employeeId,
    })
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と組織管理および休暇の参照・変更を全て求める。自分自身への付与や訂正は認めない
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", leaveGrantInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("org:manage", "leave:read", "leave:write")
    const zone = c.env.COMPANY_TIME_ZONE
    if (!zone) {
      throw new HTTPException(503, { message: "company_time_zone_unavailable" })
    }
    c.var.businessDateOf(actor.now.toISOString())
    const context = withRevisionAccess(c, actor)
    const employees = await new CompanyEmployeeDirectory(context).findForEmployeeIds([
      WorkforceIdValue.restore("employee", command.employee_id),
    ])
    if (employees instanceof Error) {
      throw new HTTPException(503, { message: "employee_directory_unavailable" })
    }
    const grants = new LeaveGrantRepository(context)
    const recordGrant = new RecordLeaveGrant(context, { grants })
    const result = await recordGrant.execute({
      ...command,
      key: key.data,
      zone,
      isEmployeeKnown: employees.length === 1,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
