import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import { AuthorizeAuditDisclosure } from "@open-base/core/system/audit/interface/queries/authorize-audit-disclosure"
import { AuthorizeSystemAuditDisclosure } from "@open-base/core/system/audit/interface/queries/authorize-system-audit-disclosure"
import { auditReadFailure } from "@/lib/system/audit/audit-read-failure"
import { systemAuditEventResponseSchema } from "@/lib/system/http/audit-disclosure-response-schemas"
import {
  SystemAuditDisclosureHttpError,
  SystemAuditEventNotFoundError,
  SystemAuditUnavailableError,
  SystemForbiddenError,
} from "@/lib/system/errors"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/audit/stable-system-audit-json.value"
import { SystemAuditEventQueryAdapter } from "@open-base/core/system/audit/infrastructure/adapters/audit/system-audit-event-query.adapter"
import { SystemAuditEventRepository } from "@open-base/core/system/audit/infrastructure/repositories/audit/system-audit-event.repository"
import { SystemFeaturePermission } from "@open-base/core/system/authorization/lib/access/system-feature-permission"
import { authenticateSystemAccessToken } from "@/lib/system/middlewares/authenticate-system-access-token"
import { systemFactory } from "@/lib/system/request-environment/system-factory"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

/** /system/audit-events/:eventId */

// @authorization permission audit:read - 一つのSystem監査イベントを開示条件に従って読む
export const GET = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("param", z.object({ eventId: z.string().uuid() })),
  zValidator("query", z.object({ purpose: z.string().trim().min(1).max(100).optional() })),
  async (context) => {
    context.header("Cache-Control", "no-store")
    const now = context.var.now()
    if (!Number.isSafeInteger(now.getTime())) {
      throw new SystemAuditUnavailableError()
    }
    const eventId = context.req.valid("param").eventId
    const auditRepository = new SystemAuditEventRepository(context)
    const authorizationJson = StableSystemAuditJsonValue.create({
      required_permission_keys: [SystemFeaturePermission.AUDIT_READ.key],
      purpose: context.req.valid("query").purpose ?? null,
    })
    if (authorizationJson instanceof Error) {
      throw new SystemAuditUnavailableError()
    }
    if (
      !context.var.permissions.has("system:admin") &&
      !context.var.permissions.has(SystemFeaturePermission.AUDIT_READ.key)
    ) {
      const deniedAudit = createAuditEvent(context.var.uuid(), {
        actorAccountId: context.var.userId,
        action: SYSTEM_AUDIT_ACTIONS.systemAuditDetail,
        targetType: "system:audit-event",
        targetId: eventId,
        outcome: "denied",
        reasonCode: "forbidden",
        authorizationJson: authorizationJson?.toString() ?? null,
        beforeJson: null,
        afterJson: null,
        metadataJson: null,
        occurredAt: now,
      })
      if (
        deniedAudit instanceof Error ||
        (await auditRepository.writeDenied(deniedAudit)) instanceof Error
      ) {
        throw new SystemAuditUnavailableError()
      }
      throw new SystemForbiddenError()
    }

    const disclosureAdapter = new AuthorizeSystemAuditDisclosure(context)
    const authorizeDisclosure = new AuthorizeAuditDisclosure(
      context,
      disclosureAdapter,
      auditRepository,
    )
    const disclosure = await authorizeDisclosure.execute({
      accountId: context.var.userId,
      tokenVersion: context.var.accountTokenVersion,
      sessionFamilyId: context.var.accountSessionFamilyId ?? null,
      permission: SystemFeaturePermission.AUDIT_READ.key,
      purpose: context.req.valid("query").purpose ?? null,
      now,
      action: SYSTEM_AUDIT_ACTIONS.systemAuditDetail,
      targetId: eventId,
    })
    if (disclosure instanceof Error || typeof disclosure === "string") {
      throw new SystemAuditDisclosureHttpError(auditReadFailure(disclosure))
    }

    const systemAuditEventQueryAdapter = new SystemAuditEventQueryAdapter(context)
    const event = await systemAuditEventQueryAdapter.findById(eventId, disclosure)
    if (event instanceof Error) {
      throw new SystemAuditUnavailableError()
    }
    const outcome = event === null ? "denied" : "succeeded"
    const readAudit = createAuditEvent(context.var.uuid(), {
      actorAccountId: context.var.userId,
      action: SYSTEM_AUDIT_ACTIONS.systemAuditDetail,
      targetType: "system:audit-event",
      targetId: eventId,
      outcome,
      reasonCode: event === null ? "not_found" : null,
      authorizationJson: authorizationJson?.toString() ?? null,
      beforeJson: null,
      afterJson: null,
      metadataJson: null,
      occurredAt: now,
    })
    if (
      readAudit instanceof Error ||
      (await auditRepository.append(readAudit, disclosure.assertions)) instanceof Error
    ) {
      throw new SystemAuditUnavailableError()
    }
    if (event === null) {
      throw new SystemAuditEventNotFoundError()
    }

    return context.json(systemAuditEventResponseSchema.parse(event), 200)
  },
)
