import { ReplayOperationPermission } from "@open-base/core/system/authorization/interface/queries/replay-operation-permission"
import { omitKeys } from "@open-base/core/lib/utils"
import { permissionKeySchema } from "@open-base/core/lib/validation/permission-key.schema"
import { SystemAuditEventValue } from "@open-base/core/system/audit/domain/values/system-audit-event.value"
import { SystemAuditActionValue } from "@open-base/core/system/audit/domain/values/system-audit-action.value"
import { systemAuditPageBoundarySchema } from "@/api/http/system/system-audit-page-boundary.schema"
import { AuthorizeAuditDisclosure } from "@open-base/core/system/audit/interface/queries/authorize-audit-disclosure"
import { AuthorizeSystemAuditDisclosure } from "@open-base/core/system/audit/interface/queries/authorize-system-audit-disclosure"
import { auditReadFailure } from "@/api/http/system/audit-read-failure"
import {
  SystemAuditDisclosureHttpError,
  SystemAuditUnavailableError,
} from "@/api/http/system/errors"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/stable-system-audit-json.value"
import { ReadOperationControls } from "@open-base/core/system/audit/interface/queries/read-operation-controls"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import { SystemFeaturePermission } from "@open-base/core/system/authorization/permissions"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { systemFactory } from "@/api/http/system/system-factory"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

// @authorization permission audit:read - 全件の開示を許された監査担当者だけが目的を明示して操作の統制を読む
export const GET = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator(
    "query",
    z
      .strictObject({
        purpose: z.string().trim().min(1).max(100),
        request_id: z.uuid().lowercase().optional(),
        principal_kind: z
          .enum(["human", "delegated_agent", "autonomous_agent", "service", "anonymous"])
          .optional(),
        phase: z.enum(["authorized", "completed", "denied", "failed", "unresolved"]).optional(),
        level: z.enum(["low", "medium", "high", "critical"]).optional(),
        check_permission: permissionKeySchema.optional(),
        resource_type: permissionKeySchema.optional(),
        resource_id: z.string().min(1).max(255).optional(),
        reason_presence: z.enum(["provided", "absent"]).optional(),
        cursor: systemAuditPageBoundarySchema.optional(),
        limit: z.coerce.number().int().min(1).max(100).default(50),
      })
      .refine(
        (q) =>
          (!q.check_permission || !!q.request_id) &&
          !!q.resource_type === !!q.resource_id &&
          (!q.resource_type || !!q.check_permission),
      ),
  ),
  async (context) => {
    context.header("Cache-Control", "no-store")
    const query = context.req.valid("query")
    const now = context.var.now()
    const auditRepository = new SystemAuditWriter(context)
    const action = new SystemAuditActionValue({ name: "systemAuditControls" }).value
    const authorize = new AuthorizeAuditDisclosure(
      context,
      new AuthorizeSystemAuditDisclosure(context),
      auditRepository,
    )
    const disclosure = await authorize.execute({
      accountId: context.var.userId,
      tokenVersion: context.var.accountTokenVersion,
      sessionFamilyId: context.var.accountSessionFamilyId ?? null,
      permission: SystemFeaturePermission.AUDIT_READ.key,
      purpose: query.purpose,
      now,
      action,
      targetId: null,
      controls: {
        hasReadPermission:
          context.var.permissions.has("system:admin") ||
          context.var.permissions.has(SystemFeaturePermission.AUDIT_READ.key),
      },
    })
    if (disclosure instanceof Error || typeof disclosure === "string") {
      throw new SystemAuditDisclosureHttpError(auditReadFailure(disclosure))
    }
    const page = await new ReadOperationControls(context).execute({
      disclosure,
      cursor: query.cursor ?? null,
      limit: query.limit,
      includeAuthority: query.check_permission !== undefined,
      requestId: query.request_id,
      principal: query.principal_kind,
      level: query.level,
      reasonPresence: query.reason_presence,
      phase: query.phase,
    })
    if (page instanceof Error) {
      throw new SystemAuditUnavailableError()
    }
    const replay = new ReplayOperationPermission()
    const data = page.data.map((row) => {
      const visible = omitKeys(row, ["authorityJson"])
      if (!query.check_permission) {
        return visible
      }
      const evaluated = replay.execute({
        authorityJson: row.authorityJson,
        permission: query.check_permission,
        resource:
          query.resource_type && query.resource_id
            ? { type: query.resource_type, id: query.resource_id }
            : null,
      })
      if (evaluated instanceof Error) {
        throw new SystemAuditUnavailableError()
      }
      return { ...visible, permissionAtEntry: evaluated }
    })
    const metadata = StableSystemAuditJsonValue.create({
      filters: {
        ...omitKeys(query, ["resource_id", "cursor"]),
        cursor: query.cursor?.toString() ?? null,
      },
      ids: page.data.map((r) => r.id),
    })
    if (metadata instanceof Error) {
      throw new SystemAuditUnavailableError()
    }
    const event = SystemAuditEventValue.create(context.var.uuid(), {
      actorAccountId: context.var.userId,
      action,
      targetType: "system:audit-event",
      targetId: null,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: JSON.stringify({
        required_permission_keys: [SystemFeaturePermission.AUDIT_READ.key],
        purpose: query.purpose,
      }),
      beforeJson: null,
      afterJson: null,
      metadataJson: metadata?.toString() ?? null,
      occurredAt: now,
    })
    if (
      event instanceof Error ||
      (await auditRepository.append(event, disclosure.assertions)) instanceof Error
    ) {
      throw new SystemAuditUnavailableError()
    }
    return context.json({ data, next_cursor: page.next_cursor }, 200)
  },
)
