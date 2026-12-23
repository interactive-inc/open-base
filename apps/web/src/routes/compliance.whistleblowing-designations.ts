import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { WhistleblowingEmployeeAdapter } from "@open-base/core/compliance/whistleblowing/infrastructure/adapters/whistleblowing-employee.adapter"
import { whistleblowingDesignationRules } from "@open-base/core/compliance/whistleblowing/lib/whistleblowing-designation-rules"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { readRequestSubmission } from "@/api/http/read-request-submission"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { requireWhistleblowingManager } from "@/api/http/compliance/require-whistleblowing-manager"
import { RecordWhistleblowingDesignation } from "@open-base/core/compliance/whistleblowing/application/record-whistleblowing-designation"
import { WhistleblowingDesignationRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-designation.repository"

const querySchema = z
  .strictObject({
    id: z.uuid().lowercase().optional(),
    status: z.enum(whistleblowingDesignationRules.WHISTLEBLOWING_DESIGNATION_STATUSES).optional(),
    history: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    offset: z.coerce.number().int().min(0).max(100000).default(0),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .refine((query) => !query.history || query.id !== undefined)

// @authorization permission - 在籍と指定の参照権限を検査し、指定の版を記録した人と時刻とともに返し、案の版には申請に回す本文を添え、通報の中身は含めない
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await requireWhistleblowingManager(c, "whistleblowing:designation:read")
    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const whistleblowingDesignationRepository = new WhistleblowingDesignationRepository(context)
    const data = await whistleblowingDesignationRepository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と指定の変更の権限を検査して人の本人だけが案と解除の案を書き、指定と解除はSystemの申請で案を書いた人とも代理とも異なる人の承認を確かめ、受諾は権限ではなく指定された本人であることで許す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", whistleblowingDesignationRules.whistleblowingDesignationSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await requireWhistleblowingManager(
      c,
      command.change.type === "acknowledged" ? "acknowledge" : "whistleblowing:designation:write",
    )
    const context = withRevisionAccess(c, actor)
    const designationsRepository = new WhistleblowingDesignationRepository(context)
    const employeeAdapter = new WhistleblowingEmployeeAdapter(context)
    const recordWhistleblowingDesignation = new RecordWhistleblowingDesignation(context, {
      designationsRepository,
      employeeAdapter,
    })
    const result = await recordWhistleblowingDesignation.execute({
      ...command,
      key: key.data,
      today: actor.today,
      actorEmployeeId: actor.employeeId ?? "",
      decidedByHuman: actor.human,
      procedure: c.env.WHISTLEBLOWING_DESIGNATION_APPROVAL_PROCEDURE,
      submission: await readRequestSubmission(c, {
        number: "application_number" in command.change ? command.change.application_number : null,
        procedure: c.env.WHISTLEBLOWING_DESIGNATION_APPROVAL_PROCEDURE,
      }),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
