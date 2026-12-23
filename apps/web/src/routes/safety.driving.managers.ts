import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { catalogQueryShape } from "@/api/http/catalog-query.schema"
import { DrivingManagerRule } from "@open-base/core/safety/driving/lib/manager/driving-manager.rule"
import { drivingManagerInputSchema } from "@/api/http/safety/driving-input"
import { RecordDrivingManager } from "@open-base/core/safety/driving/application/record-driving-manager"
import { DrivingManagerRepository } from "@open-base/core/safety/driving/infrastructure/repositories/driving-manager.repository"

/** 記録の識別子と従業員で絞る。本文では検索しない。 */
const querySchema = z
  .strictObject({
    id: catalogQueryShape.id,
    employee_id: z.uuid().lowercase().optional(),
    history: catalogQueryShape.history,
    offset: catalogQueryShape.offset,
    limit: catalogQueryShape.limit,
  })
  .refine((query) => !query.history || query.id !== undefined)

// @authorization permission - 在籍と安全運転の記録の参照権限を検査し、返す前に読んだ識別子と版を監査に残す。届出の期限の目安を添える
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("driving:read")
    const context = withRevisionAccess(c, actor)
    const drivingManagerRepository = new DrivingManagerRepository(context)
    const query = c.req.valid("query")
    const rows = await drivingManagerRepository.list({
      id: query.id,
      employeeId: query.employee_id,
      history: query.history,
      offset: query.offset,
      limit: query.limit,
    })
    const data = rows.map((row) => ({
      ...row,
      /** 公安委員会への届出の期限の目安。届け出たかは判定しない。 */
      appointment_notice_due_on: DrivingManagerRule.drivingManagerNoticeDueOn(row.starts_on),
      dismissal_notice_due_on:
        row.ends_on === null ? null : DrivingManagerRule.drivingManagerNoticeDueOn(row.ends_on),
    }))
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と安全運転の記録の変更権限を検査し、選任する従業員が名簿にいることを確かめて版を足す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", drivingManagerInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("driving:write", "driving:read")
    const today = c.var.businessDateOf(actor.now.toISOString())
    const context = withRevisionAccess(c, actor)
    const drivingManagerRepository = new DrivingManagerRepository(context)
    const recordDrivingManager = new RecordDrivingManager(context, {
      managersRepository: drivingManagerRepository,
    })
    const result = await recordDrivingManager.execute({
      ...command,
      key: key.data,
      today,
      isEmployeeRegistered: await c.var.employees.exists(command.employee_id),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
