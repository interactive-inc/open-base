import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { healthRecordInputSchema } from "@/api/http/safety/health-record-input"
import { requireHealthHandler } from "@/api/http/safety/require-health-handler"
import { AreShiftsOfEmployee } from "@open-base/core/attendance/shift/interface/queries/are-shifts-of-employee"
import { RecordHealthRecord } from "@open-base/core/safety/health/application/record-health-record"
import { HealthRecordRepository } from "@open-base/core/safety/health/infrastructure/repositories/health-record.repository"

/** 種類は必ず決め、従業員で絞る。結果、意見、措置の中身では絞らない。 */
const querySchema = z.strictObject({
  type: z.enum(["checkup", "interview", "stress_check_round", "stress_check_result"]),
  employee_id: z
    .string()
    .regex(/^\S{1,128}$/)
    .optional(),
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})

// @authorization owner - 受諾した担当者の指定を持つ在籍の人の本人だけに、受け持つ範囲の記録の種類、従業員、日付、状態を返し、原本、意見、措置は含めず、返す前に読んだ識別子と版を閲覧の記録に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await requireHealthHandler(c, "listed")
    const context = withRevisionAccess(c, actor)
    const healthRecordRepository = new HealthRecordRepository(context)
    const query = c.req.valid("query")
    const data = await healthRecordRepository.list(
      {
        type: query.type,
        employeeId: query.employee_id,
        offset: query.offset,
        limit: query.limit,
      },
      { scopes: actor.scopes, contents: actor.contents },
    )
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization owner - 受諾した担当者の指定を持つ在籍の人の本人だけが、受け持つ範囲の記録の版を足し、従業員が名簿にいることと、労働時間の状況が指す勤務の記録がその従業員のものであることを確かめ、同じ保存で閲覧の記録に残す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", healthRecordInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await requireHealthHandler(c, "recorded")
    const context = withRevisionAccess(c, actor)
    const healthRecordRepository = new HealthRecordRepository(context)
    const recordHealthRecord = new RecordHealthRecord(context, {
      contents: actor.contents,
      recordsRepository: healthRecordRepository,
    })
    if (
      command.type === "stress_check_result" &&
      command.status === "recorded" &&
      command.stress_timeline
    ) {
      if (
        Object.values(command.stress_timeline).some(
          (time) =>
            Date.parse(time) > actor.now.getTime() ||
            c.var.businessDateOf(new Date(time).toISOString()) !== time.slice(0, 10),
        )
      ) {
        throw new HTTPException(409, { message: "stress_check_sequence_invalid" })
      }
    }
    let workingTimeGuard
    if (
      command.type === "interview" &&
      command.working_time &&
      command.status === "recorded" &&
      actor.scopes.has("interview")
    ) {
      if (
        resolveDisabledFeatureKeys({
          enabledOptInApps: c.env.ENABLED_OPT_IN_APPS,
          disabledDefaultApps: c.env.DISABLED_DEFAULT_APPS,
        }).includes("shift")
      ) {
        throw new HTTPException(403, { message: "working_time_reference_forbidden" })
      }
      workingTimeGuard = await new AreShiftsOfEmployee(context).execute({
        employeeId: command.employee_id,
        ids: command.working_time.record_ids,
        revisions: command.working_time.record_revisions ?? [],
        from: command.working_time.period_from,
        to: command.working_time.period_to,
      })
    }
    const result = await recordHealthRecord.execute({
      ...command,
      key: key.data,
      today: actor.today,
      // 担当者の判定を通った要求は、人の本人のセッションに限られている。
      decidedByHuman: true,
      scopes: actor.scopes,
      isEmployeeRegistered:
        command.type === "stress_check_round" ||
        (await c.var.employees.exists(command.employee_id)),
      areWorkingTimeRecordsOwned: !!workingTimeGuard,
      workingTimeGuard: workingTimeGuard ?? undefined,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
