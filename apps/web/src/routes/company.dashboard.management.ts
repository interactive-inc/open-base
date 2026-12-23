import { GetManagementDashboard } from "@/api/http/dashboard/get-management-dashboard"
import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { ForbiddenError, UnauthorizedError } from "@/lib/errors"
import { factory } from "@/api/http/factory"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { z } from "zod"

/** 部署別の在籍人数。 */
const zAppDepartmentHeadcount = z.object({
  department_name: z.string().nullable(),
  headcount: z.number(),
})

/** 期間ごとの目標達成(done)率。done_rate は 0-1。 */
const zAppGoalDoneRate = z.object({
  period: z.string(),
  total: z.number(),
  done: z.number(),
  done_rate: z.number(),
})

/** 経営ダッシュボードの横断集計レスポンス(GET /dashboard/management)。集計のみで予測は持たない。 */
const zAppManagementDashboard = z.object({
  employee_count: z.number(),
  department_headcounts: z.array(zAppDepartmentHeadcount),
  recent_join_count: z.number(),
  recent_retire_count: z.number(),
  attendance_record_count: z.number(),
  leave_request_count: z.number(),
  leave_pending_count: z.number(),
  expense_count: z.number(),
  expense_pending_count: z.number(),
  open_review_cycle_count: z.number(),
  pending_application_count: z.number(),
  goal_done_rates: z.array(zAppGoalDoneRate),
})

// @authorization permission - 権限キーで判定する
/** GET /dashboard/management — 経営ダッシュボードの横断集計。management_dashboard:view のみ。 */
export const GET = factory.createHandlers(verifyBearer, async (c) => {
  const session = c.var.session

  if (session === null) {
    throw new UnauthorizedError()
  }

  if (session.hasPermission("management_dashboard:view") === false) {
    throw new ForbiddenError()
  }

  const getManagementDashboard = new GetManagementDashboard(c)
  const summary = await getManagementDashboard.run()

  if (summary instanceof ApplicationError) {
    throw toHttpException(summary)
  }

  const body = zAppManagementDashboard.parse(summary)

  return c.json(body, 200)
})
