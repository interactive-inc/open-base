import { OpenAuthorizedDisclosurePolicies } from "@open-base/core/system/audit/interface/operations/open-authorized-disclosure-policies"
import { PublishSystemAuditDisclosurePolicy } from "@open-base/core/system/audit/application/audit/publish-system-audit-disclosure-policy"
import { auditDisclosureCommandSchema } from "@open-base/core/system/audit/lib/events/system-audit-disclosure-policy"
import { SystemAuditDisclosurePolicyRepository } from "@open-base/core/system/audit/infrastructure/repositories/audit/system-audit-disclosure-policy.repository"
import { AuthorizeAuditPolicy } from "@open-base/core/system/authorization/interface/queries/authorize-audit-policy"
import { toAuditDisclosureHttpFailure } from "@/lib/system/audit/to-audit-disclosure-http-failure"
import {
  auditDisclosurePolicyResponseSchema,
  auditDisclosureCurrentPolicyResponseSchema,
} from "@/lib/system/http/audit-disclosure-response-schemas"
import { SystemAuditDisclosureHttpError } from "@/lib/system/errors"
import { authenticateSystemAccessToken } from "@/lib/system/middlewares/authenticate-system-access-token"
import { requireSystemStepUp } from "@/lib/system/middlewares/require-system-step-up"
import { systemFactory } from "@/lib/system/request-environment/system-factory"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

// @authorization permission system:admin - 現在の人の管理資格で開示設定の最新版を読む
export const GET = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator(
    "query",
    z.strictObject({
      scope: auditDisclosureCommandSchema.shape.scope,
    }),
  ),
  async (context) => {
    context.header("Cache-Control", "no-store")
    const authorization = new AuthorizeAuditPolicy(context)
    const proof = await authorization.execute({
      accountId: context.var.userId,
      tokenVersion: context.var.accountTokenVersion,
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
  zValidator(
    "json",
    auditDisclosureCommandSchema.omit({
      actorAccountId: true,
    }),
  ),
  async (context) => {
    context.header("Cache-Control", "no-store")
    const now = context.var.now()
    const authorization = new AuthorizeAuditPolicy(context)
    const proof = await authorization.execute({
      accountId: context.var.userId,
      tokenVersion: context.var.accountTokenVersion,
      sessionFamilyId: context.var.accountSessionFamilyId ?? null,
      now,
      stepUpToken: context.req.header("x-system-step-up") ?? "",
    })
    if (proof instanceof Error || proof === "forbidden") {
      throw new SystemAuditDisclosureHttpError(toAuditDisclosureHttpFailure(proof))
    }
    const publishSystemAuditDisclosurePolicy = new PublishSystemAuditDisclosurePolicy(context, {
      policies: new OpenAuthorizedDisclosurePolicies(context, { assertions: proof }),
    })
    const result = await publishSystemAuditDisclosurePolicy.execute({
      ...context.req.valid("json"),
      actorAccountId: context.var.userId,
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
