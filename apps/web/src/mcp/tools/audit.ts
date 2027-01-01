import { permissionKeySchema } from "@open-base/core/lib/validation/permission-key.schema"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { registerApiTool } from "@/mcp/lib/api-tool"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { segment } from "@/mcp/lib/segment"
import { intentNote } from "@/mcp/lib/intent-note"
import { stepUpNote } from "@/mcp/lib/step-up-note"
import { stepUpToken } from "@/mcp/lib/step-up-token"

const outcome = z.enum(["succeeded", "denied", "failed"])
const exactSecond = z.iso.datetime({ offset: true, precision: 0 })
const companyFilters = {
  actor_account_id: z.uuid().lowercase().optional(),
  action: z.string().min(1).max(200).optional(),
  target_type: z.string().min(1).max(200).optional(),
  target_id: z.string().max(512).optional(),
  outcome: outcome.optional(),
}
const labels = z.array(z.string().trim().min(1).max(100)).max(64).nullable()

/** Companyの監査台帳とSystemの監査台帳の閲覧・出力、監査の開示条件を扱う。 */
export function registerAuditTools(server: McpServer) {
  registerApiTool(server, {
    name: "company_audit_events_list",
    description:
      "Search the Company audit log. Timestamps are exact seconds with offset. Continue with cursor. Reading is itself audited.",
    annotations: toolAnnotations.readOnly,
    input: {
      ...companyFilters,
      from: exactSecond.optional(),
      to: exactSecond.optional(),
      limit: z.number().int().min(1).max(100).optional(),
      cursor: z.string().min(1).max(4096).optional(),
    },
    request: (query) => ({ path: "/company/audit-events", query }),
  })
  registerApiTool(server, {
    name: "company_audit_events_show",
    description: "Read one Company audit event. Reading is itself audited.",
    annotations: toolAnnotations.readOnly,
    input: { event_id: z.uuid().lowercase() },
    request: ({ event_id }) => ({ path: `/company/audit-events/${segment(event_id)}` }),
  })
  registerApiTool(server, {
    name: "company_audit_events_export",
    description: `Export Company audit events in a range of at most 31 days as CSV text. The export is itself audited. ${intentNote}`,
    annotations: { ...toolAnnotations.write, idempotentHint: true },
    input: { ...companyFilters, from: exactSecond, to: exactSecond },
    request: (body) => ({ path: "/company/audit-event-exports", method: "POST", json: body }),
  })
  registerApiTool(server, {
    name: "system_operation_controls_list",
    description:
      "Read authorization, denial, completion and failure records for audited operations. Requires full audit disclosure and a purpose. Supply request_id and check_permission to replay the recorded technical permission, optionally for a resource_type and resource_id pair. Without a resource this checks any scope. Null means no evidence. Phase unresolved means an authorization without a recorded result, never proof of failure. Use next_cursor to continue.",
    annotations: toolAnnotations.readOnly,
    input: {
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
      cursor: z.string().max(64).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    request: (query) => ({ path: "/system/operation-controls", query }),
  })
  registerApiTool(server, {
    name: "system_audit_events_list",
    description:
      "Search the append-only System audit log under the disclosure policy. Pass the boundary from the first page to later pages. Reading is itself audited.",
    annotations: toolAnnotations.readOnly,
    input: {
      purpose: z.string().trim().min(1).max(100).optional(),
      action: z.string().min(3).max(200).optional(),
      actor_account_id: z.string().min(1).max(255).optional(),
      outcome: outcome.optional(),
      target_type: z.string().min(1).max(200).optional(),
      target_id: z.string().min(1).max(512).optional(),
      occurred_from: z.iso.datetime().optional(),
      occurred_to: z.iso.datetime().optional(),
      limit: z.number().int().min(1).max(100).optional(),
      offset: z.number().int().min(0).optional(),
      boundary: z.string().max(64).optional(),
    },
    request: (query) => ({ path: "/system/audit-events", query }),
  })
  registerApiTool(server, {
    name: "system_audit_events_show",
    description:
      "Read one System audit event under the disclosure policy. Reading is itself audited.",
    annotations: toolAnnotations.readOnly,
    input: {
      event_id: z.uuid().lowercase(),
      purpose: z.string().trim().min(1).max(100).optional(),
    },
    request: ({ event_id, purpose }) => ({
      path: `/system/audit-events/${segment(event_id)}`,
      query: { purpose },
    }),
  })
  registerApiTool(server, {
    name: "audit_disclosure_policies_show",
    description:
      "Read the current audit disclosure policy for every Account (*) or one Account. Requires system:admin.",
    annotations: toolAnnotations.readOnly,
    input: { scope: z.union([z.literal("*"), z.uuid().lowercase()]) },
    request: (query) => ({ path: "/system/audit-disclosure-policies", query }),
  })
  registerApiTool(server, {
    name: "audit_disclosure_policies_publish",
    description: `Publish a new revision of the audit disclosure policy: which fields, target types and purposes may be disclosed, until when. Requires system:admin. ${intentNote} ${stepUpNote}`,
    annotations: toolAnnotations.write,
    input: {
      scope: z.union([z.literal("*"), z.uuid().lowercase()]),
      commandId: z.uuid().lowercase(),
      expectedRevision: z.number().int().nonnegative(),
      enabled: z.boolean(),
      allowedFields: z
        .array(
          z.enum([
            "actor_account_id",
            "target_id",
            "reason_code",
            "authorization_json",
            "before_json",
            "after_json",
            "metadata_json",
          ]),
        )
        .max(7),
      allowedTargetTypes: labels,
      allowedPurposes: labels,
      expiresAt: z.iso.datetime().nullable(),
      reason: z.string().trim().min(1).max(1000),
      step_up_token: stepUpToken,
    },
    request: ({ step_up_token, ...body }) => ({
      path: "/system/audit-disclosure-policies",
      method: "POST",
      json: body,
      stepUpToken: step_up_token,
    }),
  })
}
