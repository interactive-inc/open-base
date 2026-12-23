import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { requireHealthHandler } from "@/api/http/safety/require-health-handler"
import { HealthRetention } from "@open-base/core/safety/health/lib/retention/health-retention"
import { HealthRecordRepository } from "@open-base/core/safety/health/infrastructure/repositories/health-record.repository"

const params = z.strictObject({ record: z.uuid().lowercase() })

// @authorization owner - 受諾した担当者の指定を持つ在籍の人の本人だけに、受け持つ範囲の記録の全ての版を返し、受け持たない範囲の記録は無い記録と同じく扱い、返す前に閲覧の記録に残す。暗号化した項目を開けなければ平文を返さず503にする
export const GET = factory.createHandlers(verifyBearer, zValidator("param", params), async (c) => {
  const actor = await requireHealthHandler(c, "read")
  const context = withRevisionAccess(c, actor)
  const healthRecordRepository = new HealthRecordRepository(context)
  const { record: id } = c.req.valid("param")
  const record = await healthRecordRepository.read(id, {
    scopes: actor.scopes,
    contents: actor.contents,
  })
  if (record instanceof ApplicationError) {
    throw toHttpException(record)
  }
  const latest = record?.versions[0]
  if (!record || !latest) {
    throw new HTTPException(404, { message: "health_record_not_found" })
  }
  return c.json({
    ...record,
    /** 医師の意見を聴く日の目安。健康診断だけが持ち、遅れを判定しない。 */
    opinion_due_on: latest.type === "checkup" ? HealthRetention.checkupOpinionDueOn(latest) : null,
    /** 記録を保存する最後の日。期間の定めが無ければ null。 */
    retain_until: HealthRetention.healthRetainUntil(latest.type, latest.recorded_on),
  })
})
