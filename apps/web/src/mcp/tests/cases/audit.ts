import { ids } from "@/mcp/tests/cases/ids"
import { stepUp, type ToolCase } from "@/mcp/tests/support/tool-cases"

const range = { from: "2026-11-01T00:00:00Z", to: "2026-11-02T00:00:00Z" }
const policy = {
  scope: "*",
  commandId: ids.a,
  expectedRevision: 1,
  enabled: true,
  allowedFields: ["target_id"],
  allowedTargetTypes: null,
  allowedPurposes: ["investigation"],
  expiresAt: null,
  reason: "Allow investigations",
}

export const auditCases: ReadonlyArray<ToolCase> = [
  {
    tool: "list_company_audit_events",
    args: { action: "employee.updated", ...range, limit: 10 },
    method: "GET",
    path: "/company/audit-events",
    query: { action: "employee.updated", ...range, limit: "10" },
  },
  {
    tool: "get_company_audit_event",
    args: { event_id: ids.a },
    method: "GET",
    path: `/company/audit-events/${ids.a}`,
  },
  {
    tool: "export_company_audit_events",
    args: { outcome: "denied", ...range },
    method: "POST",
    path: "/company/audit-event-exports",
    body: { outcome: "denied", ...range },
  },
  {
    tool: "list_operation_controls",
    args: { purpose: "investigation", phase: "unresolved", principal_kind: "delegated_agent" },
    method: "GET",
    path: "/system/operation-controls",
    query: { purpose: "investigation", phase: "unresolved", principal_kind: "delegated_agent" },
  },
  {
    tool: "list_operation_audit_events",
    args: { purpose: "investigation", outcome: "failed" },
    method: "GET",
    path: "/system/audit-events",
    query: { purpose: "investigation", outcome: "failed" },
  },
  {
    tool: "get_operation_audit_event",
    args: { event_id: ids.a, purpose: "investigation" },
    method: "GET",
    path: `/system/audit-events/${ids.a}`,
    query: { purpose: "investigation" },
  },
  {
    tool: "get_audit_disclosure_policy",
    args: { scope: "*" },
    method: "GET",
    path: "/system/audit-disclosure-policies",
    query: { scope: "*" },
  },
  {
    tool: "publish_audit_disclosure_policy",
    args: { ...policy, step_up_token: stepUp },
    method: "POST",
    path: "/system/audit-disclosure-policies",
    headers: { "x-system-step-up": stepUp },
    body: policy,
  },
]
