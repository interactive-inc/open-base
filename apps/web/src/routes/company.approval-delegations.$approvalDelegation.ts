import { UnauthorizedError } from "@/lib/errors"
import { requireActiveActor } from "@/api/http/application-requests/require-active-actor"
import { revokeApprovalDelegation } from "@/api/http/application-requests/revoke-approval-delegation"
import { validateIntParam } from "@/lib/validate-int-param"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { factory } from "@/api/http/factory"

// @authorization owner - 委任元本人だけが取消できる
export const DELETE = factory.createHandlers(verifyBearer, async (c) => {
  const session = c.var.session
  if (session === null) {
    throw new UnauthorizedError()
  }
  await revokeApprovalDelegation(c, {
    number: validateIntParam(c.req.param("approvalDelegation"), "delegation"),
    delegatorAccountId: await requireActiveActor(c, session.accountId),
    revokedAt: new Date(c.env.NOW ?? Date.now()),
  })

  return c.body(null, 204)
})
