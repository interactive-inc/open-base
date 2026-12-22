import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import { readSystemAuditPageBoundarySchema } from "@/lib/system/operations/read-system-audit-page-boundary-schema"
import { AuthorizeAuditDisclosure } from "@open-base/core/system/audit/interface/queries/authorize-audit-disclosure"
import { AuthorizeSystemAuditDisclosure } from "@open-base/core/system/audit/interface/queries/authorize-system-audit-disclosure"
import { auditReadFailure } from "@/lib/system/audit/audit-read-failure"
import { systemAuditEventResponseSchema } from "@/lib/system/http/audit-disclosure-response-schemas"
import {
  SystemAuditDisclosureHttpError,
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

/** /system/audit-events */

// @authorization permission audit:read - append-only System監査台帳を固定上限で読む
export const GET = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator(
    "query",
    z.object({
      purpose: z.string().trim().min(1).max(100).optional(),
      action: z.string().min(3).max(200).optional(),
      actor_account_id: z.string().min(1).max(255).optional(),
      outcome: z.enum(["succeeded", "denied", "failed"]).optional(),
      target_type: z.string().min(1).max(200).optional(),
      target_id: z.string().min(1).max(512).optional(),
      occurred_from: z.iso.datetime().optional(),
      occurred_to: z.iso.datetime().optional(),
      limit: z.coerce.number().int().min(1).max(100).default(50),
      offset: z.coerce.number().int().min(0).max(10_000).default(0),
      // 最初のページの応答の boundary を続きのページへ渡すと、その後に追記された行で位置がずれない。
      boundary: readSystemAuditPageBoundarySchema().optional(),
    }),
  ),
  async (context) => {
    context.header("Cache-Control", "no-store")
    const now = context.var.now()
    if (!Number.isSafeInteger(now.getTime())) {
      throw new SystemAuditUnavailableError()
    }
    const auditRepository = new SystemAuditEventRepository(context)
    const authorizationJson = StableSystemAuditJsonValue.create({
      required_permission_keys: [SystemFeaturePermission.AUDIT_READ.key],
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
        action: SYSTEM_AUDIT_ACTIONS.systemAuditList,
        targetType: "system:audit-event",
        targetId: null,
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

    const query = context.req.valid("query")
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
      purpose: query.purpose ?? null,
      now,
      action: SYSTEM_AUDIT_ACTIONS.systemAuditList,
      targetId: null,
    })
    if (disclosure instanceof Error || typeof disclosure === "string")
      throw new SystemAuditDisclosureHttpError(auditReadFailure(disclosure))

    const systemAuditEventQueryAdapter = new SystemAuditEventQueryAdapter(context)
    const page = await systemAuditEventQueryAdapter.list(
      {
        action: query.action ?? null,
        actorAccountId: query.actor_account_id ?? null,
        outcome: query.outcome ?? null,
        targetType: query.target_type ?? null,
        targetId: query.target_id ?? null,
        occurredFrom: query.occurred_from === undefined ? null : new Date(query.occurred_from),
        occurredTo: query.occurred_to === undefined ? null : new Date(query.occurred_to),
        limit: query.limit,
        offset: query.offset,
        boundary: query.boundary ?? null,
      },
      disclosure,
    )
    if (page instanceof Error) {
      throw new SystemAuditUnavailableError()
    }
    const metadataJson = StableSystemAuditJsonValue.create({
      purpose: query.purpose ?? null,
      action: query.action ?? null,
      actor_account_id: query.actor_account_id ?? null,
      boundary: query.boundary?.toString() ?? null,
      limit: query.limit,
      offset: query.offset,
      outcome: query.outcome ?? null,
      target_id: query.target_id ?? null,
      target_type: query.target_type ?? null,
    })
    if (metadataJson instanceof Error) {
      throw new SystemAuditUnavailableError()
    }
    const succeededAudit = createAuditEvent(context.var.uuid(), {
      actorAccountId: context.var.userId,
      action: SYSTEM_AUDIT_ACTIONS.systemAuditList,
      targetType: "system:audit-event",
      targetId: null,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: authorizationJson?.toString() ?? null,
      beforeJson: null,
      afterJson: null,
      metadataJson: metadataJson?.toString() ?? null,
      occurredAt: now,
    })
    if (
      succeededAudit instanceof Error ||
      (await auditRepository.append(succeededAudit, disclosure.assertions)) instanceof Error
    ) {
      throw new SystemAuditUnavailableError()
    }

    return context.json(
      {
        events: page.events.map((event) => systemAuditEventResponseSchema.parse(event)),
        total: page.total,
        limit: query.limit,
        offset: query.offset,
        boundary: page.boundary?.toString() ?? null,
      },
      200,
    )
  },
)
