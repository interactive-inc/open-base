import { SystemAuditEventValue } from "@open-base/core/system/audit/domain/values/system-audit-event.value"
import { SystemAuditActionValue } from "@open-base/core/system/audit/domain/values/system-audit-action.value"
import { SystemAuditPageBoundaryValue } from "@open-base/core/system/audit/domain/values/system-audit-page-boundary.value"
import { AuthorizeAuditDisclosure } from "@open-base/core/system/audit/interface/queries/authorize-audit-disclosure"
import { AuthorizeSystemAuditDisclosure } from "@open-base/core/system/audit/interface/queries/authorize-system-audit-disclosure"
import { auditReadFailure } from "@/api/http/system/audit-read-failure"
import { systemAuditEventResponseSchema } from "@/api/http/system/system-audit-event-response.schema"
import {
  SystemAuditDisclosureHttpError,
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

/** /system/audit-events */
const systemAuditPageBoundarySchema = z
  .string()
  .max(64)
  .transform((text, context) => {
    const boundary = SystemAuditPageBoundaryValue.parse(text)

    if (boundary instanceof Error) {
      context.addIssue({ code: "custom", message: "boundary is invalid" })
      return z.NEVER
    }

    return boundary
  })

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
      boundary: systemAuditPageBoundarySchema.optional(),
    }),
  ),
  async (context) => {
    context.header("Cache-Control", "no-store")
    const now = context.var.now()
    if (!Number.isSafeInteger(now.getTime())) {
      throw new SystemAuditUnavailableError()
    }
    const auditRepository = new SystemAuditWriter(context)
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
      const deniedAudit = SystemAuditEventValue.create(context.var.uuid(), {
        actorAccountId: context.var.userId,
        action: new SystemAuditActionValue({ name: "systemAuditList" }).value,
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
      action: new SystemAuditActionValue({ name: "systemAuditList" }).value,
      targetId: null,
    })
    if (disclosure instanceof Error || typeof disclosure === "string") {
      throw new SystemAuditDisclosureHttpError(auditReadFailure(disclosure))
    }

    const systemAuditEventQueryAdapter = new SystemAuditEventQuery(context)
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
    const succeededAudit = SystemAuditEventValue.create(context.var.uuid(), {
      actorAccountId: context.var.userId,
      action: new SystemAuditActionValue({ name: "systemAuditList" }).value,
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
