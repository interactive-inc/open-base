import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { readRequestSubmission } from "@/api/http/read-request-submission"
import { healthDesignationInputSchema } from "@/api/http/safety/health-designation-input"
import { isEmployeeActiveWithAccount } from "@/api/http/safety/is-employee-active-with-account"
import { requireHealthManager } from "@/api/http/safety/require-health-manager"
import { RecordHealthDesignation } from "@open-base/core/safety/health/application/record-health-designation"
import { HealthDesignationRepository } from "@open-base/core/safety/health/infrastructure/repositories/health-designation.repository"

const querySchema = z
  .strictObject({
    id: z.uuid().lowercase().optional(),
    status: z.enum(["proposed", "withdrawn", "designated", "released"]).optional(),
    history: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    /** 指定された本人が、権限なしで自分の指定だけを読む。 */
    mine: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    offset: z.coerce.number().int().min(0).default(0),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .refine((query) => !query.history || query.id !== undefined)

// @authorization permission - 在籍と指定の参照権限を検査し、`mine` のときは権限ではなく指定された本人の指定だけに絞り、指定の版を記録した人と時刻とともに返し、案の版には申請に回す本文を添え、健康の記録は含めない
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const { mine, ...query } = c.req.valid("query")
    const actor = await requireHealthManager(c, mine ? "designee" : "health:designation:read")
    const context = withRevisionAccess(c, actor)
    const healthDesignationRepository = new HealthDesignationRepository(context)
    const data = await healthDesignationRepository.list({
      ...query,
      ...(mine ? { employee_id: actor.employeeId ?? "" } : {}),
    })
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と指定の変更権限を検査して人の本人だけが案と取り下げと解除を書き、指定はSystemの申請で案を書いた人とも代理とも異なる人の承認を確かめ、受諾は権限ではなく指定された本人であることで許す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", healthDesignationInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await requireHealthManager(
      c,
      command.change.type === "acknowledged" ? "designee" : "health:designation:write",
    )
    const context = withRevisionAccess(c, actor)
    const healthDesignationRepository = new HealthDesignationRepository(context)
    const recordHealthDesignation = new RecordHealthDesignation(context, {
      designationsRepository: healthDesignationRepository,
    })
    const result = await recordHealthDesignation.execute({
      ...command,
      key: key.data,
      today: actor.today,
      actorEmployeeId: actor.employeeId ?? "",
      decidedByHuman: actor.human,
      isEmployeeActiveWithAccount: await isEmployeeActiveWithAccount(
        c,
        command.employee_id,
        actor.today,
      ),
      procedure: c.env.HEALTH_DESIGNATION_APPROVAL_PROCEDURE,
      submission: await readRequestSubmission(c, {
        number: "application_number" in command.change ? command.change.application_number : null,
        procedure: c.env.HEALTH_DESIGNATION_APPROVAL_PROCEDURE,
      }),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
