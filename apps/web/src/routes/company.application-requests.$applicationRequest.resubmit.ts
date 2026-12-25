import { ApplicationStateValue } from "@open-base/core/company/procedure/domain/values/application-state.value"
import { ResubmitApplication } from "@open-base/core/company/procedure/application/resubmit-application"
import { openApplicationWrite } from "@/api/http/application-requests/open-application-write"
import { parseJsonValue } from "@/api/http/application-requests/parse-json-value"
import { InternalError, UnauthorizedError } from "@/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { jsonPayloadSchema } from "@/lib/json-payload-schema"
import { validateIntParam } from "@/lib/validate-int-param"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { factory } from "@/api/http/factory"
import { ApplicationError } from "@open-base/core/lib/errors"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

// @authorization owner - 本人のリソースに限定する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", z.object({ payload: jsonPayloadSchema })),
  async (c) => {
    const session = c.var.session
    if (session === null) {
      throw new UnauthorizedError()
    }

    const { company, deps } = await openApplicationWrite(c)
    const resubmitApplication = new ResubmitApplication(company, deps)

    const resubmitted = await resubmitApplication.execute({
      number: validateIntParam(c.req.param("applicationRequest"), "application"),
      payload: c.req.valid("json").payload,
      applicant: { accountId: session.accountId, employeeId: session.employeeId },
      resubmittedAt: new Date(c.env.NOW ?? Date.now()),
    })

    if (resubmitted instanceof ApplicationError) {
      throw toHttpException(resubmitted)
    }

    const payload = parseJsonValue(resubmitted.proposal.bodyJson)
    if (payload instanceof Error) {
      throw new InternalError("invalid application payload", { cause: payload })
    }
    const state = new ApplicationStateValue({ proposal: resubmitted.proposal })
    return c.json(
      {
        id: resubmitted.proposal.number,
        status: state.status,
        current_step: state.currentStep,
        payload: payload.value,
      },
      200,
    )
  },
)
