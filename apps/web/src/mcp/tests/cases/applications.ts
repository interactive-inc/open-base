import { ids } from "@/mcp/tests/cases/ids"
import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const template = {
  name: "Example request",
  category: "general",
  schema_json: { fields: [] },
}
const steps = [{ key: "manager", name: "Manager", approvers: [{ type: "direct_manager" }] }]

export const applicationCases: ReadonlyArray<ToolCase> = [
  {
    tool: "list_application_templates",
    args: { category: "general" },
    method: "GET",
    path: "/company/application-templates",
    query: { category: "general" },
  },
  {
    tool: "submit_application",
    args: {
      template_code: "expense",
      payload: { amount: 1 },
      idempotency_key: "0b7e2c1a-1111-4111-8111-aaaaaaaaaaaa",
    },
    method: "POST",
    path: "/company/application-requests",
    body: { template_code: "expense", payload: { amount: 1 } },
    headers: { "idempotency-key": "0b7e2c1a-1111-4111-8111-aaaaaaaaaaaa" },
  },
  {
    tool: "search_applications",
    args: { status: "pending" },
    method: "GET",
    path: "/company/application-requests",
    query: { status: "pending" },
  },
  {
    tool: "list_inbox_applications",
    args: {},
    method: "GET",
    path: "/company/application-requests/inbox",
  },
  {
    tool: "get_application",
    args: { application_id: "12", version: "2" },
    rejectedArgs: [
      { application_id: "../admin" },
      { application_id: "0x10" },
      { application_id: "12", version: "0" },
    ],
    method: "GET",
    path: "/company/application-requests/12",
    query: { version: "2" },
  },
  {
    tool: "list_all_applications",
    args: { include: "payload", status: "pending", limit: 10 },
    method: "GET",
    path: "/company/application-requests/admin",
    query: { include: "payload", status: "pending", limit: "10" },
  },
  {
    tool: "list_my_applications",
    args: { offset: 20 },
    method: "GET",
    path: "/company/application-requests/me",
    query: { offset: "20" },
  },
  {
    tool: "withdraw_application",
    args: { application_id: "12" },
    method: "DELETE",
    path: "/company/application-requests/12",
  },
  {
    tool: "resubmit_application",
    args: { application_id: "12", payload: { amount: 2 } },
    method: "POST",
    path: "/company/application-requests/12/resubmit",
    body: { payload: { amount: 2 } },
  },
  {
    tool: "list_application_workflow_repairs",
    args: {},
    method: "GET",
    path: "/company/application-requests/workflow-repairs",
  },
  {
    tool: "reassign_application_workflow_step",
    args: { application_id: "12", candidate_employee_ids: [ids.a], reason: "No approver" },
    method: "POST",
    path: "/company/application-requests/12/reassign-workflow-step",
    body: { candidate_employee_ids: [ids.a], reason: "No approver" },
  },
  {
    tool: "get_application_template",
    args: { code: "example.change:v2" },
    method: "GET",
    path: "/company/application-templates/example.change%3Av2",
  },
  {
    tool: "create_application_template",
    args: { code: "example", ...template },
    method: "POST",
    path: "/company/application-templates",
    body: { code: "example", ...template },
  },
  {
    tool: "update_application_template",
    args: { code: "example", ...template },
    method: "PUT",
    path: "/company/application-templates/example",
    body: template,
  },
  {
    tool: "delete_application_template",
    args: { code: "example" },
    method: "DELETE",
    path: "/company/application-templates/example",
  },
  {
    tool: "get_application_template_workflow",
    args: { code: "example" },
    method: "GET",
    path: "/company/application-templates/example/workflow",
  },
  {
    tool: "save_application_template_workflow",
    args: { code: "example", expected_revision: 3, steps },
    method: "PUT",
    path: "/company/application-templates/example/workflow",
    body: { version: 1, steps, expected_revision: 3 },
  },
  {
    tool: "list_approval_delegations",
    args: {},
    method: "GET",
    path: "/company/approval-delegations",
  },
  {
    tool: "create_approval_delegation",
    args: {
      delegate_employee_code: "E002",
      starts_at: "2026-11-01T00:00:00+09:00",
      ends_at: "2026-11-08T00:00:00+09:00",
    },
    method: "POST",
    path: "/company/approval-delegations",
    body: {
      delegate_employee_code: "E002",
      template_code: null,
      starts_at: "2026-11-01T00:00:00+09:00",
      ends_at: "2026-11-08T00:00:00+09:00",
    },
  },
  {
    tool: "create_approval_delegation",
    args: {
      application: { number: 5, version: 2 },
      delegate_employee_code: "E002",
      starts_at: "2026-11-01T00:00:00+09:00",
      ends_at: "2026-11-08T00:00:00+09:00",
    },
    rejectedArgs: [
      {
        application: { number: 5 },
        delegate_employee_code: "E002",
        starts_at: "2026-11-01T00:00:00+09:00",
        ends_at: "2026-11-08T00:00:00+09:00",
      },
    ],
    method: "POST",
    path: "/company/approval-delegations",
    body: {
      application: { number: 5, version: 2 },
      delegate_employee_code: "E002",
      template_code: null,
      starts_at: "2026-11-01T00:00:00+09:00",
      ends_at: "2026-11-08T00:00:00+09:00",
    },
  },
  {
    tool: "revoke_approval_delegation",
    args: { delegation_id: "5" },
    rejectedArgs: [{ delegation_id: "1/approve" }, { delegation_id: "0" }],
    method: "DELETE",
    path: "/company/approval-delegations/5",
  },
]
