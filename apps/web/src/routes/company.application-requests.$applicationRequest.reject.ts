import { decideSystemApplication } from "@/api/http/application-requests/decide-system-application"
import { factory } from "@/api/http/factory"
import { requireBrowserDecision } from "@/api/http/auth/require-browser-decision"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { validateIntParam } from "@/lib/validate-int-param"
import { zValidator } from "@hono/zod-validator"
import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { UnauthorizedError } from "@/lib/errors"
import { z } from "zod"

/** 承認・却下（POST /application-requests/:applicationRequest/approve, /reject）のレスポンス。 */
const zAppApplicationDecision = z.object({
  status: z.enum(["pending", "approved", "rejected"]),
})

// @authorization service - 人がブラウザーでサインインした要求に限り、session を application service に渡して判定する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator(
    "json",
    z.object({
      decision_target: z
        .object({
          proposal_version: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
          proposal_digest: z.string().regex(/^[a-f0-9]{64}$/),
          task_key: z.string().min(1).max(100),
          task_round: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
        })
        .strict(),
      comment: z
        .string({ error: "却下にはコメントが必須です" })
        .min(1, "却下にはコメントが必須です")
        .max(3_000),
    }),
  ),
  async (c) => {
    const applicationId = validateIntParam(c.req.param("applicationRequest"), "application")
    requireBrowserDecision(c, "application", String(applicationId))

    const body = c.req.valid("json")

    const session = c.var.session

    if (session === null) {
      throw new UnauthorizedError()
    }

    const updated = await decideSystemApplication(c, {
      number: applicationId,
      actorEmployeeId: session.employeeId,
      action: "reject",
      decisionTarget: {
        proposalVersion: body.decision_target.proposal_version,
        proposalDigest: body.decision_target.proposal_digest,
        taskKey: body.decision_target.task_key,
        taskRound: body.decision_target.task_round,
      },
      comment: body.comment,
      decidedAt: new Date(c.env.NOW ?? Date.now()),
    })

    if (updated instanceof ApplicationError) {
      throw toHttpException(updated)
    }

    const responseBody = zAppApplicationDecision.parse({ status: updated.status })

    return c.json(responseBody, 200)
  },
)
