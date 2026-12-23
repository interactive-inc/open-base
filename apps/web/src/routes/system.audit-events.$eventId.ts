import { SystemAuditEventValue } from "@open-base/core/system/audit/domain/values/system-audit-event.value"
import { SystemAuditActionValue } from "@open-base/core/system/audit/domain/values/system-audit-action.value"
import { AuthorizeAuditDisclosure } from "@open-base/core/system/audit/interface/queries/authorize-audit-disclosure"
import { AuthorizeSystemAuditDisclosure } from "@open-base/core/system/audit/interface/queries/authorize-system-audit-disclosure"
import { auditReadFailure } from "@/api/http/system/audit-read-failure"
import { systemAuditEventResponseSchema } from "@/api/http/system/system-audit-event-response.schema"
import {
  SystemAuditDisclosureHttpError,
  SystemAuditEventNotFoundError,
  SystemAuditUnavailableError,
  SystemForbiddenError,
} from "@/api/http/system/errors"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/stable-system-audit-json.value"
import { SystemAuditEventQuery } from "@open-base/core/system/audit/interface/queries/system-audit-event-query"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import { SystemFeaturePermission } from "@open-base/core/system/authorization/permissions"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { systemFactory } from "@/api/http/system/system-factory"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

/** /system/audit-events/:eventId */

// @authorization permission audit:read - 一つのSystem監査イベントを開示条件に従って読む
export const GET = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("param", z.object({ eventId: z.string().uuid().lowercase() })),
  zValidator("query", z.object({ purpose: z.string().trim().min(1).max(100).optional() })),
  async (context) => {
    context.header("Cache-Control", "no-store")
    const now = context.var.now()
    if (!Number.isSafeInteger(now.getTime())) {
      throw new SystemAuditUnavailableError()
    }
    const eventId = context.req.valid("param").eventId
    const auditRepository = new SystemAuditWriter(context)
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
      const deniedAudit = SystemAuditEventValue.create(context.var.uuid(), {
        actorAccountId: context.var.userId,
        action: new SystemAuditActionValue({ name: "systemAuditDetail" }).value,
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
      action: new SystemAuditActionValue({ name: "systemAuditDetail" }).value,
      targetId: eventId,
    })
    if (disclosure instanceof Error || typeof disclosure === "string") {
      throw new SystemAuditDisclosureHttpError(auditReadFailure(disclosure))
    }

    const systemAuditEventQueryAdapter = new SystemAuditEventQuery(context)
    const event = await systemAuditEventQueryAdapter.findById(eventId, disclosure)
    if (event instanceof Error) {
      throw new SystemAuditUnavailableError()
    }
    const outcome = event === null ? "denied" : "succeeded"
    const readAudit = SystemAuditEventValue.create(context.var.uuid(), {
      actorAccountId: context.var.userId,
      action: new SystemAuditActionValue({ name: "systemAuditDetail" }).value,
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
