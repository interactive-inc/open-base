import { z } from "zod"
import { PublishSystemAuditDisclosurePolicy } from "@open-base/core/system/audit/application/publish-system-audit-disclosure-policy"
import { auditDisclosureInputSchema } from "@/api/http/system/audit-disclosure-input"
import { auditDisclosureScopeInputSchema } from "@/api/http/system/audit-disclosure-scope-query"
import { SystemAuditDisclosurePolicyRepository } from "@open-base/core/system/audit/infrastructure/repositories/system-audit-disclosure-policy.repository"
import { AuthorizeAdministratorOperation } from "@open-base/core/system/authorization/interface/queries/authorize-administrator-operation"
import { toAuditDisclosureHttpFailure } from "@/api/http/system/to-audit-disclosure-http-failure"
import { auditDisclosurePolicySchema } from "@/api/http/system/audit-disclosure-policy.schema"
import { SystemAuditDisclosureHttpError } from "@/api/http/system/errors"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { requireSystemStepUp } from "@/api/http/system/require-system-step-up"
import { systemFactory } from "@/api/http/system/system-factory"
import { zValidator } from "@hono/zod-validator"

const auditDisclosurePolicyResponseSchema = z.strictObject({
  policy: auditDisclosurePolicySchema,
  replayed: z.boolean(),
})

const auditDisclosureCurrentPolicyResponseSchema = z.strictObject({
  policy: auditDisclosurePolicySchema.nullable(),
})

// @authorization permission system:admin - 現在の人の管理資格で開示設定の最新版を読む
export const GET = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("query", auditDisclosureScopeInputSchema),
  async (context) => {
    context.header("Cache-Control", "no-store")
    const authorization = new AuthorizeAdministratorOperation(context)
    const proof = await authorization.execute({
      accountId: context.var.userId,
      tokenVersion: context.var.accountTokenVersion,
      authentication: context.var.bearerReadAuthentication,
      sessionFamilyId: context.var.accountSessionFamilyId ?? null,
      now: context.var.now(),
      stepUpToken: null,
    })
    if (proof instanceof Error || proof === "forbidden") {
      throw new SystemAuditDisclosureHttpError(toAuditDisclosureHttpFailure(proof))
    }
    const systemAuditDisclosurePolicyRepository = new SystemAuditDisclosurePolicyRepository(context)
    const result = await systemAuditDisclosurePolicyRepository.findCurrent(
      {
        assertions: proof,
      },
      context.req.valid("query").scope,
    )
    if (result instanceof Error) {
      throw new SystemAuditDisclosureHttpError(toAuditDisclosureHttpFailure(result))
    }
    return context.json(
      auditDisclosureCurrentPolicyResponseSchema.parse({ policy: result ?? null }),
      200,
    )
  },
)

// @authorization permission system:admin - 人の再認証と現在の管理資格で開示条件を版付きで公開する
export const POST = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  requireSystemStepUp,
  zValidator("json", auditDisclosureInputSchema),
  async (context) => {
    context.header("Cache-Control", "no-store")
    const now = context.var.now()
    const authorization = new AuthorizeAdministratorOperation(context)
    const proof = await authorization.execute({
      accountId: context.var.userId,
      tokenVersion: context.var.accountTokenVersion,
      authentication: context.var.bearerReadAuthentication,
      sessionFamilyId: context.var.accountSessionFamilyId ?? null,
      now,
      stepUpToken: context.req.header("x-system-step-up") ?? "",
    })
    if (proof instanceof Error || proof === "forbidden") {
      throw new SystemAuditDisclosureHttpError(toAuditDisclosureHttpFailure(proof))
    }
    const policies = new SystemAuditDisclosurePolicyRepository(context)
    const publishSystemAuditDisclosurePolicy = new PublishSystemAuditDisclosurePolicy(context, {
      policies,
    })
    const result = await publishSystemAuditDisclosurePolicy.execute({
      ...context.req.valid("json"),
      actorAccountId: context.var.userId,
      authorization: { assertions: proof },
      now,
    })
    if (result instanceof Error) {
      throw new SystemAuditDisclosureHttpError(toAuditDisclosureHttpFailure(result))
    }
    return context.json(
      auditDisclosurePolicyResponseSchema.parse({
        policy: result.policy,
        replayed: result.replayed,
      }),
      result.replayed ? 200 : 201,
    )
  },
)
