import type { SystemHonoEnv } from "@/api/http/system/system-hono-env"
import { SystemWorkItemHttpError } from "@/api/http/work/errors"
import { requestControls } from "@/lib/request-controls"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { PrepareChangeAudit } from "@open-base/core/system/audit/interface/operations/prepare-change-audit"
import { AuthorizeSystemRead } from "@open-base/core/system/authorization/interface/queries/authorize-system-read"
import { ReadUsedStepUpGrant } from "@open-base/core/system/identity/interface/queries/read-used-step-up-grant"
import { SystemWorkItemError } from "@open-base/core/work/task/domain/errors"
import { SystemWorkActorValue } from "@open-base/core/work/task/domain/values/system-work-actor.value"
import { SystemWorkAuthenticationValue } from "@open-base/core/work/task/domain/values/system-work-authentication.value"
import type { SystemWorkAuthorization } from "@open-base/core/work/task/infrastructure/adapters/system-work-authorization"
import type { Context } from "hono"

type WorkPermission =
  | "system:work:read"
  | "system:work:create"
  | "system:work:perform"
  | "system:work:review"
  | "system:work:manage"

/**
 * 作業の依頼を読み書きする主体。操作の権限と閲覧の権限の両方か、`system:admin` を持つ人とエージェントに限る。同じ確かめを、
 * 読み書きと同じバッチにも並べる。直前の再認証は `requireSystemStepUp` を通した入口だけが済ませたものとし、使った再認証が
 * 保存する時にも取り消されていないことを確かめる。
 */
export async function requireWorkAccess(c: Context<SystemHonoEnv>, permission: WorkPermission) {
  c.header("Cache-Control", "no-store")
  const authentication = c.var.bearerReadAuthentication
  const now = c.var.now()
  if (authentication === undefined) {
    throw new SystemWorkItemHttpError(new SystemWorkItemError("forbidden"))
  }
  const proof = await new AuthorizeSystemRead(c).execute({ authentication, at: now })
  if (proof instanceof Error) {
    throw new SystemWorkItemHttpError(new SystemWorkItemError("unavailable", proof))
  }
  const isAdmin = proof?.permissionKeys.has("system:admin") === true
  if (
    proof === null ||
    (!isAdmin &&
      !(proof.permissionKeys.has("system:work:read") && proof.permissionKeys.has(permission)))
  ) {
    throw new SystemWorkItemHttpError(new SystemWorkItemError("forbidden"))
  }
  const assertions = proof.assertions(now)
  if (assertions instanceof Error) {
    throw new SystemWorkItemHttpError(new SystemWorkItemError("unavailable", assertions))
  }
  const stepUp = requestControls.has(c, "step_up")
    ? await new ReadUsedStepUpGrant(c).execute({
        accountId: authentication.accountId,
        token: c.req.header("x-system-step-up") ?? "",
        at: now,
      })
    : null
  if (stepUp instanceof Error) {
    throw new SystemWorkItemHttpError(new SystemWorkItemError("unavailable", stepUp))
  }
  const actor = SystemWorkActorValue.restore({
    accountId: authentication.accountId,
    principalId: proof.principalId ?? "",
    kind: proof.principalKind ?? "",
  })
  const recorded = SystemWorkAuthenticationValue.restore({
    tokenVersion: authentication.tokenVersion,
    credentialId: authentication.machineCredentialId,
    stepUpGrantId: stepUp?.id ?? null,
  })
  if (actor instanceof Error || recorded instanceof Error) {
    throw new SystemWorkItemHttpError(new SystemWorkItemError("forbidden"))
  }
  const requestId = c.var.auditContext.requestId
  const changeAudit = new PrepareChangeAudit(c)
  const authorization: SystemWorkAuthorization = {
    actor,
    authentication: recorded,
    isAdmin,
    isReauthenticated: stepUp !== null,
    permission,
  }
  return {
    authorization,
    context: withRevisionAccess(c, {
      guards: [...assertions, ...(stepUp?.guards ?? [])],
      accountId: authentication.accountId,
      requestId,
      now,
      disclose: async () => {},
      audit: (change) =>
        changeAudit.execute({
          actorAccountId: authentication.accountId,
          authorization: {
            permission,
            principal_id: actor.principalId,
            principal_kind: actor.kind,
            token_version: recorded.tokenVersion,
            credential_id: recorded.credentialId,
            step_up_grant_id: recorded.stepUpGrantId,
          },
          change,
          request: { request_id: requestId },
          occurredAt: now,
        }),
    }),
  }
}
