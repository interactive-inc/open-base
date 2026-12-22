import { InternalError, NotFoundError, UnauthorizedError } from "@/lib/http/errors"
import { activeDelegations } from "@/api/http/approval-delegations/active-delegations"
import { validateIntParam } from "@/lib/http/validate-int-param"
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
    throw new InternalError("failed to revoke delegation")
  }

  return c.body(null, 204)
})
