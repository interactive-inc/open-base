/** /system/accounts/:accountId/identities */
import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"
import { SystemPasskeyEnrollmentAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/system-passkey-enrollment.adapter"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import {
  SystemAccountNotFoundError,
  SystemForbiddenError,
  SystemIdentityConflictError,
  SystemIdentityInvalidError,
  SystemIdentityUnavailableError,
  SystemInvalidSessionError,
  SystemPasswordInvalidError,
} from "@/lib/system/errors"
import { zAccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { SystemPasswordValue } from "@open-base/core/system/identity/domain/values/auth/system-password.value"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/audit/stable-system-audit-json.value"
import { IdentityBindingEntity } from "@open-base/core/system/identity/domain/entities/identity-binding.entity"
import { hashPassword } from "@open-base/core/system/identity/lib/auth/hash-password"
import { SystemAuditEventRepository } from "@open-base/core/system/audit/infrastructure/repositories/audit/system-audit-event.repository"
import { SystemAccountCatalogRepository } from "@open-base/core/system/authorization/infrastructure/repositories/iam/system-account-catalog.repository"
import { SystemIdentityCatalogRepository } from "@open-base/core/system/authorization/infrastructure/repositories/identity/system-identity-catalog.repository"
import { authenticateSystemAccessToken } from "@/lib/system/middlewares/authenticate-system-access-token"
import { requireSystemStepUp } from "@/lib/system/middlewares/require-system-step-up"
import { systemFactory } from "@/lib/system/request-environment/system-factory"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

// @authorization permission iam:read - AccountのIdentity bindingと公開profileだけを読む
export const GET = systemFactory.createHandlers(authenticateSystemAccessToken, async (context) => {
  if (!context.var.permissions.has("system:admin") && !context.var.permissions.has("iam:read")) {
    throw new SystemForbiddenError()
  }
  const accountId = zAccountId.safeParse(context.req.param("accountId"))
  if (!accountId.success) {
    throw new SystemAccountNotFoundError()
  }
  const systemAccountCatalogRepository = new SystemAccountCatalogRepository(context)
  const account = await systemAccountCatalogRepository.find(accountId.data)
  if (account instanceof Error) {
    throw new SystemIdentityUnavailableError()
  }
  if (account === null) {
    throw new SystemAccountNotFoundError()
  }
  const systemIdentityCatalogRepository = new SystemIdentityCatalogRepository(context)
  const identities = await systemIdentityCatalogRepository.findMany(accountId.data)
  if (identities instanceof Error) {
    throw new SystemIdentityUnavailableError()
  }

  return context.json(
    {
      identities: identities.map((identity) => ({
        id: identity.binding.id,
        account_id: identity.binding.accountId,
        provider: identity.binding.provider,
        subject: identity.binding.subject,
        state: identity.binding.state,
        email: identity.email,
        email_verified: identity.isEmailVerified,
        last_used_at: identity.lastUsedAt?.toISOString() ?? null,
        created_at: identity.binding.createdAt.toISOString(),
        activated_at: identity.binding.activatedAt?.toISOString() ?? null,
        revoked_at: identity.binding.revokedAt?.toISOString() ?? null,
      })),
      total: identities.length,
    },
    200,
  )
})

// @authorization permission iam:write - provider credentialをIdentityと同じtransactionで作る
export const POST = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  requireSystemStepUp,
  zValidator(
    "json",
    z.discriminatedUnion("provider", [
      z
        .object({
          provider: z.literal("passkey"),
          email: z
            .string()
            .trim()
            .toLowerCase()
            .email()
            .min(3)
            .max(254)
            .regex(/^[\x20-\x7e]+$/),
        })
        .strict(),
      z
        .object({
          provider: z.literal("password"),
          email: z
            .string()
            .trim()
            .toLowerCase()
            .email()
            .min(3)
            .max(254)
            .regex(/^[\x20-\x7e]+$/),
          password: z.string().min(12).max(200),
        })
        .strict(),
      z
        .object({
          provider: z.enum(["google", "github", "oidc"]),
          subject: z
            .string()
            .min(1)
            .max(255)
            .regex(/^[\x20-\x7e]+$/),
          email: z.string().trim().toLowerCase().email().max(254).nullable(),
          email_verified: z.boolean(),
        })
        .strict(),
    ]),
  ),
  async (context) => {
    if (!context.var.permissions.has("system:admin") && !context.var.permissions.has("iam:write")) {
      throw new SystemForbiddenError()
    }
    const actorAccountId = zAccountId.safeParse(context.var.userId)
    const targetAccountId = zAccountId.safeParse(context.req.param("accountId"))
    if (!actorAccountId.success) {
      throw new SystemInvalidSessionError()
    }
    if (!targetAccountId.success) {
      throw new SystemAccountNotFoundError()
    }
    const now = context.var.now()
    if (!Number.isSafeInteger(now.getTime())) {
      throw new SystemIdentityUnavailableError()
    }
    const body = context.req.valid("json")
    if (
      body.provider === "password" &&
      !(SystemPasswordValue.create(body.password) instanceof SystemPasswordValue)
    ) {
      throw new SystemPasswordInvalidError()
    }
    const subject =
      body.provider === "passkey"
        ? targetAccountId.data
        : body.provider === "password"
          ? body.email
          : body.subject
    const email = body.email
    const isEmailVerified =
      body.provider === "password" || body.provider === "passkey" ? true : body.email_verified
    const binding = IdentityBindingEntity.create({
      id: crypto.randomUUID(),
      accountId: targetAccountId.data,
      provider: body.provider,
      subject,
      createdAt: now,
      activatedAt: body.provider === "passkey" ? null : now,
      revokedAt: null,
    })
    if (binding instanceof Error) {
      throw new SystemIdentityInvalidError()
    }
    const pepper = context.env.PEPPER_SECRET
    if (body.provider === "password" && (pepper === undefined || pepper.length === 0)) {
      throw new SystemIdentityUnavailableError()
    }
    const passwordHash =
      body.provider === "password" && pepper !== undefined
        ? await hashPassword(body.password, pepper).catch((caught: unknown) =>
            caught instanceof Error ? caught : new Error("failed to hash System password"),
          )
        : null
    if (passwordHash instanceof Error) {
      console.error(
        JSON.stringify({ event: "system_identity_password_hash_failed", error: passwordHash.name }),
      )
      throw new SystemIdentityUnavailableError()
    }
    const afterJson = StableSystemAuditJsonValue.create({
      account_id: binding.accountId,
      email,
      email_verified: isEmailVerified,
      provider: binding.provider,
      subject: binding.subject,
    })
    if (afterJson instanceof Error) {
      throw new SystemIdentityUnavailableError()
    }
    const auditEvent = createAuditEvent(context.var.uuid(), {
      actorAccountId: actorAccountId.data,
      action: SYSTEM_AUDIT_ACTIONS.systemIdentityCreated,
      targetType: "system:identity",
      targetId: binding.id,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: null,
      beforeJson: null,
      afterJson: afterJson?.toString() ?? null,
      metadataJson: null,
      occurredAt: now,
    })
    if (auditEvent instanceof Error) {
      throw new SystemIdentityUnavailableError()
    }
    let enrollment = null
    if (body.provider === "passkey") {
      const enrollmentAdapter = new SystemPasskeyEnrollmentAdapter(context)
      enrollment = await enrollmentAdapter.prepare({
        accountId: targetAccountId.data,
        identityId: binding.id,
        reason: "provisioning",
        issuedByAccountId: actorAccountId.data,
        now,
      })
    }
    if (enrollment instanceof Error) {
      throw new SystemIdentityUnavailableError()
    }
    const auditRepository = new SystemAuditEventRepository(context)
    const auditStatements = auditRepository.prepareAppend(auditEvent)
    const systemIdentityCatalogRepository = new SystemIdentityCatalogRepository(context)
    const creation = await systemIdentityCatalogRepository.create({
      actorAccountId: actorAccountId.data,
      binding,
      email,
      isEmailVerified,
      passwordHash,
      auditStatements: [...auditStatements, ...(enrollment?.statements ?? [])],
    })
    if (creation instanceof Error) {
      throw new SystemIdentityUnavailableError()
    }
    if (creation === "forbidden") {
      throw new SystemForbiddenError()
    }
    if (creation === "conflict") {
      throw new SystemIdentityConflictError()
    }

    return context.json(
      {
        id: binding.id,
        account_id: binding.accountId,
        provider: binding.provider,
        subject: binding.subject,
        state: binding.state,
        email,
        email_verified: isEmailVerified,
        last_used_at: null,
        created_at: binding.createdAt.toISOString(),
        activated_at: binding.activatedAt?.toISOString() ?? null,
        revoked_at: null,
        ...(enrollment === null
          ? {}
          : {
              passkey_enrollment: {
                token: enrollment.token,
                expires_at: enrollment.expiresAt.toISOString(),
              },
            }),
      },
      201,
    )
  },
)
