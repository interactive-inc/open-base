/** /system/browser-sessions */
import { readSystemSessionMaxLifetimeMilliseconds } from "@open-base/core/system/identity/lib/auth/read-system-session-max-lifetime"
import {
  SystemBrowserLoginCodeUnavailableError,
  SystemLoginCodeInvalidError,
} from "@/lib/system/errors"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/audit/stable-system-audit-json.value"
import { IssueSystemSession } from "@open-base/core/system/identity/application/auth/issue-system-session"
import { ConsumeSystemBrowserLoginCodeAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/consume-system-browser-login-code.adapter"
import { SystemAccessTokenIssuer } from "@open-base/core/system/identity/lib/auth/system-access-token-issuer"
import { systemLoginCodeHash } from "@open-base/core/system/identity/lib/auth/system-login-code-hash"
import { SystemAccountRepository } from "@open-base/core/system/identity/infrastructure/repositories/auth/system-account.repository"
import { SystemSessionMaterialService } from "@open-base/core/system/identity/lib/auth/system-session-material-service"
import { SystemSessionRepository } from "@open-base/core/system/identity/infrastructure/repositories/auth/system-session.repository"
import { systemFactory } from "@/lib/system/request-environment/system-factory"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

// @authorization public - one-time code自体をcredentialとしてSystem Sessionへ交換する
export const POST = systemFactory.createHandlers(
  zValidator("json", z.object({ code: z.string().min(1).max(200) })),
  async (context) => {
    const now = context.var.now()
    if (!Number.isSafeInteger(now.getTime())) {
      throw new SystemBrowserLoginCodeUnavailableError()
    }

    const codeHash = await systemLoginCodeHash(context.req.valid("json").code)
    if (codeHash instanceof Error) {
      throw new SystemBrowserLoginCodeUnavailableError()
    }
    const consumeSystemBrowserLoginCodeAdapter = new ConsumeSystemBrowserLoginCodeAdapter(context)
    const consumed = await consumeSystemBrowserLoginCodeAdapter.consumeSystemBrowserLoginCode(
      codeHash,
      now,
    )
    if (consumed instanceof Error) {
      throw new SystemBrowserLoginCodeUnavailableError()
    }
    if (consumed === null) {
      throw new SystemLoginCodeInvalidError()
    }

    const systemAccountRepository = new SystemAccountRepository(context)
    const account = await systemAccountRepository.find(consumed.accountId)
    if (account instanceof Error) {
      throw new SystemBrowserLoginCodeUnavailableError()
    }
    // codeは発行元credentialへ束縛する。token versionの更新やSession familyの失効の後は、
    // 失効前に発行したcodeを現在のtoken versionのSessionへ交換させない。
    if (
      account === null ||
      account.status !== "active" ||
      account.tokenVersion !== consumed.tokenVersion ||
      !consumed.sessionFamilyActive
    ) {
      throw new SystemLoginCodeInvalidError()
    }

    const sessionTtlMilliseconds = Number(context.env.SYSTEM_SESSION_TTL_SECONDS ?? 604_800) * 1_000
    const sessionMaxLifetimeMilliseconds = readSystemSessionMaxLifetimeMilliseconds(
      context.env.SYSTEM_SESSION_MAX_LIFETIME_SECONDS,
    )
    const metadataJson = StableSystemAuditJsonValue.create({
      transport: "system.browser-sessions",
    })
    if (
      !Number.isSafeInteger(sessionTtlMilliseconds) ||
      sessionTtlMilliseconds <= 0 ||
      sessionMaxLifetimeMilliseconds instanceof Error ||
      metadataJson instanceof Error
    ) {
      throw new SystemBrowserLoginCodeUnavailableError()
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
    const issuance = await issueSystemSession.execute({
      sessionTtlMilliseconds,
      sessionMaxLifetimeMilliseconds,
      accountId: account.id,
      tokenVersion: consumed.tokenVersion,
      now,
      auditContext: { authorizationJson: null, metadataJson: metadataJson?.toString() ?? null },
    })
    if (issuance instanceof Error) {
      throw new SystemBrowserLoginCodeUnavailableError()
    }
    if (issuance.kind === "rejected") {
      throw new SystemLoginCodeInvalidError()
    }

    return context.json(
      {
        account_id: issuance.accountId,
        access_token: issuance.accessToken,
        refresh_token: issuance.rawToken,
        session_id: issuance.sessionId,
        expires_at: issuance.expiresAt.toISOString(),
      },
      201,
    )
  },
)
