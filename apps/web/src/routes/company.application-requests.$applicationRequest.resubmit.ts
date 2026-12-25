import { ApplicationStateValue } from "@open-base/core/company/procedure/domain/values/application-state.value"
import { reviseSystemApplication } from "@/api/http/application-requests/revise-system-application"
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

    const result = await reviseSystemApplication(c, {
      number: validateIntParam(c.req.param("applicationRequest"), "application"),
      applicantId: session.employeeId,
      payload: c.req.valid("json").payload,
      revisedAt: new Date(c.env.NOW ?? Date.now()),
      mode: "resubmit",
    })

    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }

    const payload = parseJsonValue(result.bodyJson)
    if (payload instanceof Error) {
      throw new InternalError("invalid application payload", { cause: payload })
    }
    const state = new ApplicationStateValue({ proposal: result })
    return c.json(
      {
        id: result.number,
        status: state.status,
        current_step: state.currentStep,
        payload: payload.value,
      },
      200,
    )
  },
)
