import { zValidator } from "@hono/zod-validator"
import { CompanyOperationError } from "@open-base/core/company/kernel/domain/errors"
import { ChangeUnitPrivacy } from "@open-base/core/company/organization/application/change-unit-privacy"
import { z } from "zod"
import { CompanyBodyInvalidError, CompanyQueryInvalidError } from "@/api/http/company/errors"
import { companyFactory } from "@/api/http/company/factory"
import { openUnitWrite } from "@/api/http/company/open-unit-write"
import { readUnitResponses } from "@/api/http/company/read-unit-responses"
import { toHttpException } from "@/api/http/company/to-http-exception"

// @authorization permission - チームは持ち主かorg:writeを持つ人、部署はorg:writeを持つ人が非公開の印を変える
export const PUT = companyFactory.createHandlers(
  zValidator("param", z.object({ unit: z.string().min(1).max(128) }), (validation) => {
    if (!validation.success) {
      throw new CompanyQueryInvalidError(validation.error)
    }
  }),
  zValidator("json", z.strictObject({ private: z.boolean() }), (validation) => {
    if (!validation.success) {
      throw new CompanyBodyInvalidError(validation.error)
    }
  }),
  async (context) => {
    const { actor, company, deps } = await openUnitWrite(context)
    const changeUnitPrivacy = new ChangeUnitPrivacy(company, deps)
    const result = await changeUnitPrivacy.execute({
      actor,
      unitId: context.req.valid("param").unit,
      isPrivate: context.req.valid("json").private,
    })
    if (result instanceof CompanyOperationError) {
      throw toHttpException(result)
    }
    const [unit] = await readUnitResponses(company, { actor, unitId: result.id })

    return context.json(unit, 200)
  },
)
