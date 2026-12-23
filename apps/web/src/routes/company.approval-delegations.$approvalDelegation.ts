import { InternalError, NotFoundError, UnauthorizedError } from "@/lib/errors"
import { activeDelegations } from "@/api/http/application-requests/active-delegations"
import { validateIntParam } from "@/lib/validate-int-param"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { factory } from "@/api/http/factory"

// @authorization owner - 委任元本人だけが取消できる
export const DELETE = factory.createHandlers(verifyBearer, async (c) => {
  const session = c.var.session
  if (session === null) {
    throw new UnauthorizedError()
  }
  const delegations = await activeDelegations(c, session.accountId)
  const result = await delegations.repository.revoke({
    number: validateIntParam(c.req.param("approvalDelegation"), "delegation"),
    delegatorAccountId: delegations.accountId,
    revokedAt: new Date(c.env.NOW ?? Date.now()),
  })
  if (result === "not_found") {
    throw new NotFoundError("delegation not found")
  }
  if (result instanceof Error) {
    throw new InternalError("failed to revoke delegation", { cause: result })
  }

  return c.body(null, 204)
})
