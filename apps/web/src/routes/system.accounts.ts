/** /system/accounts */
import { SystemOperationGuard } from "@/api/http/system/system-operation-guard"
import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { SystemAuditEventValue } from "@open-base/core/system/audit/domain/values/system-audit-event.value"
import { SystemAuditActionValue } from "@open-base/core/system/audit/domain/values/system-audit-action.value"
import {
  SystemAccountConflictError,
  SystemAccountUnavailableError,
  SystemForbiddenError,
} from "@/api/http/system/errors"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/stable-system-audit-json.value"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import { SystemAccountCatalogRepository } from "@open-base/core/system/authorization/infrastructure/repositories/system-account-catalog.repository"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { requireSystemStepUp } from "@/api/http/system/require-system-step-up"
import { systemFactory } from "@/api/http/system/system-factory"

// @authorization permission iam:read - Company profileを含まないSystem Accountだけを読む
export const GET = systemFactory.createHandlers(authenticateSystemAccessToken, async (context) => {
  if (!context.var.permissions.has("system:admin") && !context.var.permissions.has("iam:read")) {
    throw new SystemForbiddenError()
  }

  const systemAccountCatalogRepository = new SystemAccountCatalogRepository(context)
  const accounts = await systemAccountCatalogRepository.findMany()
  if (accounts instanceof Error) {
    throw new SystemAccountUnavailableError()
  }

  await new SystemOperationGuard(context).check("iam:read")
  return context.json(
    {
      accounts: accounts.map((account) => ({
        id: account.id,
        status: account.status,
        token_version: account.tokenVersion,
        role_keys: account.roleKeys,
        created_at: account.createdAt.toISOString(),
        updated_at: account.updatedAt.toISOString(),
      })),
      total: accounts.length,
    },
    200,
  )
})

// @authorization permission iam:write - Company主体を作らずopaque System Accountだけを作る
export const POST = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  requireSystemStepUp,
  async (context) => {
    if (!context.var.permissions.has("system:admin") && !context.var.permissions.has("iam:write")) {
      throw new SystemForbiddenError()
    }

    const now = context.var.now()
    const accountId = new AccountIdValue({ value: crypto.randomUUID() }).value
    if (!Number.isSafeInteger(now.getTime())) {
      throw new SystemAccountUnavailableError()
    }
    const afterJson = StableSystemAuditJsonValue.create({ status: "active", token_version: 0 })
    if (afterJson instanceof Error) {
      throw new SystemAccountUnavailableError()
    }
    const auditEvent = SystemAuditEventValue.create(context.var.uuid(), {
      actorAccountId: context.var.userId,
      action: new SystemAuditActionValue({ name: "systemAccountCreated" }).value,
      targetType: "system:account",
      targetId: accountId,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: null,
      beforeJson: null,
      afterJson: afterJson?.toString() ?? null,
      metadataJson: null,
      occurredAt: now,
    })
    if (auditEvent instanceof Error) {
      throw new SystemAccountUnavailableError()
    }
    const auditRepository = new SystemAuditWriter(context)
    const auditStatements = auditRepository.prepareAppend(auditEvent)
    const repository = new SystemAccountCatalogRepository(context)
    const creation = await repository.create(
      accountId,
      now,
      auditStatements,
      await new SystemOperationGuard(context).prepare("iam:write"),
    )
    if (creation instanceof Error) {
      throw new SystemAccountUnavailableError()
    }
    if (creation === "forbidden") {
      throw new SystemForbiddenError()
    }
    if (creation === "conflict") {
      throw new SystemAccountConflictError()
    }

    return context.json(
      {
        id: accountId,
        status: "active" as const,
        token_version: 0,
        role_keys: [] as string[],
        created_at: now.toISOString(),
        updated_at: now.toISOString(),
      },
      201,
    )
  },
)
