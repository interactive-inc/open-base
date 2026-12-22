/** /system/cli-sessions */
import { readSystemSessionMaxLifetimeMilliseconds } from "@open-base/core/system/identity/lib/auth/read-system-session-max-lifetime"
import { SystemCLICodeInvalidError, SystemCLILoginUnavailableError } from "@/lib/system/errors"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/audit/stable-system-audit-json.value"
import { SystemAccessTokenSecretValue } from "@open-base/core/system/identity/domain/values/auth/system-access-token-secret.value"
import { IssueSystemSession } from "@open-base/core/system/identity/application/auth/issue-system-session"
import { ConsumeSystemCliLoginCodeAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/consume-system-cli-login-code.adapter"
import { SystemAccessTokenIssuer } from "@open-base/core/system/identity/lib/auth/system-access-token-issuer"
import { SystemAccountRepository } from "@open-base/core/system/identity/infrastructure/repositories/auth/system-account.repository"
import { systemLoginCodeHash } from "@open-base/core/system/identity/lib/auth/system-login-code-hash"
import { SystemSessionMaterialService } from "@open-base/core/system/identity/lib/auth/system-session-material-service"
import { SystemSessionRepository } from "@open-base/core/system/identity/infrastructure/repositories/auth/system-session.repository"
import { systemFactory } from "@/lib/system/request-environment/system-factory"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

// @authorization public - one-time CLI codeをcredentialとしてSystem Sessionへ交換する
export const POST = systemFactory.createHandlers(
  zValidator("json", z.object({ code: z.string().min(1).max(200) })),
  async (context) => {
    const now = context.var.now()
    const sessionTtlMilliseconds = Number(context.env.SYSTEM_SESSION_TTL_SECONDS ?? 604_800) * 1_000
    const sessionMaxLifetimeMilliseconds = readSystemSessionMaxLifetimeMilliseconds(
      context.env.SYSTEM_SESSION_MAX_LIFETIME_SECONDS,
    )
    const metadataJson = StableSystemAuditJsonValue.create({ transport: "system.cli-sessions" })
    if (
      metadataJson instanceof Error ||
      !Number.isSafeInteger(sessionTtlMilliseconds) ||
      sessionTtlMilliseconds <= 0 ||
      sessionMaxLifetimeMilliseconds instanceof Error ||
      !(
        SystemAccessTokenSecretValue.create(context.env.JWT_SECRET ?? "") instanceof
        SystemAccessTokenSecretValue
      )
    ) {
      throw new SystemCLILoginUnavailableError()
    }

    const codeHash = await systemLoginCodeHash(context.req.valid("json").code)
    if (codeHash instanceof Error) {
      throw new SystemCLILoginUnavailableError()
    }

    const consumeSystemCliLoginCodeAdapter = new ConsumeSystemCliLoginCodeAdapter(context)
    const consumed = await consumeSystemCliLoginCodeAdapter.consumeSystemCliLoginCode(codeHash, now)
    if (consumed instanceof Error) {
      throw new SystemCLILoginUnavailableError()
    }
    if (consumed === null) {
      throw new SystemCLICodeInvalidError()
    }

    const systemAccountRepository = new SystemAccountRepository(context)
    const account = await systemAccountRepository.find(consumed.accountId)
    if (account instanceof Error) {
      throw new SystemCLILoginUnavailableError()
    }
    // codeは発行時のtoken versionへ束縛し、その後の失効を越えてSessionへ交換させない。
    if (
      account === null ||
      account.status !== "active" ||
      account.tokenVersion !== consumed.tokenVersion
    ) {
      throw new SystemCLICodeInvalidError()
    }
    const accountRepository = new SystemAccountRepository(context)
    const sessionRepository = new SystemSessionRepository(context)
    const materialService = new SystemSessionMaterialService()
    const accessTokenIssuer = new SystemAccessTokenIssuer(context.env.JWT_SECRET ?? "")
    const issueSystemSession = new IssueSystemSession(context, {
      accountRepository,
      sessionRepository,
      materialService,
      accessTokenIssuer,
    })
    const issued = await issueSystemSession.execute({
      sessionTtlMilliseconds,
      sessionMaxLifetimeMilliseconds,
      accountId: account.id,
      tokenVersion: consumed.tokenVersion,
      now,
      auditContext: { authorizationJson: null, metadataJson: metadataJson?.toString() ?? null },
    })
    if (issued instanceof Error) {
      throw new SystemCLILoginUnavailableError()
    }
    if (issued.kind === "rejected") {
      throw new SystemCLICodeInvalidError()
    }

    return context.json(
      {
        account_id: issued.accountId,
        access_token: issued.accessToken,
        refresh_token: issued.rawToken,
        session_id: issued.sessionId,
        expires_at: issued.expiresAt.toISOString(),
      },
      201,
    )
  },
)
