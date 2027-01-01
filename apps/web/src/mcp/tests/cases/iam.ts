import { ids } from "@/mcp/tests/cases/ids"
import { stepUp, type ToolCase } from "@/mcp/tests/support/tool-cases"

const role = { name: "Example reader", description: null, permission_keys: ["iam:read"] }
const application = {
  name: "Reports",
  permissions: [{ key: "app:reports:read", description: "Read reports" }],
}
const principal = "/system/principals/principal-1"
const criteria = [
  { responsibility_code: "APPROVER", scope: { scope_type: "region", region_code: "R1" } },
]

export const iamCases: ReadonlyArray<ToolCase> = [
  { tool: "list_roles", args: {}, method: "GET", path: "/system/roles" },
  { tool: "get_role", args: { role_id: ids.a }, method: "GET", path: `/system/roles/${ids.a}` },
  {
    tool: "create_role",
    args: { key: "example:reader", ...role, step_up_token: stepUp },
    method: "POST",
    path: "/system/roles",
    headers: { "x-system-step-up": stepUp },
    body: { key: "example:reader", resource_type: null, ...role },
  },
  {
    tool: "update_role",
    args: { role_id: ids.a, ...role, step_up_token: stepUp },
    method: "PATCH",
    path: `/system/roles/${ids.a}`,
    headers: { "x-system-step-up": stepUp },
    body: role,
  },
  {
    tool: "delete_role",
    args: { role_id: ids.a, step_up_token: stepUp },
    method: "DELETE",
    path: `/system/roles/${ids.a}`,
    headers: { "x-system-step-up": stepUp },
  },
  { tool: "list_registered_apps", args: {}, method: "GET", path: "/system/applications" },
  {
    tool: "register_app",
    args: { id: ids.a, key: "reports", ...application, step_up_token: stepUp },
    method: "POST",
    path: "/system/applications",
    headers: { "x-system-step-up": stepUp },
    body: { id: ids.a, key: "reports", ...application },
  },
  {
    tool: "update_registered_app",
    args: {
      application_id: ids.a,
      ...application,
      expected_revision: 1,
      reason: "Add",
      step_up_token: stepUp,
    },
    method: "PATCH",
    path: `/system/applications/${ids.a}`,
    headers: { "x-system-step-up": stepUp },
    body: { ...application, expected_revision: 1, reason: "Add" },
  },
  {
    tool: "list_permission_definitions",
    args: {},
    method: "GET",
    path: "/system/permission-definitions",
  },
  { tool: "get_ledger_capabilities", args: {}, method: "GET", path: "/company/capabilities" },
  {
    tool: "resolve_authority_holders",
    args: {
      organization_id: ids.organization,
      as_of: "2026-11-01",
      subject_employee_id: null,
      criteria,
    },
    method: "POST",
    path: "/company/authority-resolutions",
    headers: { "x-company-organization-id": ids.organization },
    body: { as_of: "2026-11-01", subject_employee_id: null, criteria },
  },
  { tool: "list_principals", args: {}, method: "GET", path: "/system/principals" },
  {
    tool: "get_principal",
    args: { principal_id: "principal-1" },
    method: "GET",
    path: principal,
  },
  {
    tool: "create_principal",
    args: {
      principal: { kind: "connector", name: "Example connector", connector_id: ids.b },
      step_up_token: stepUp,
    },
    method: "POST",
    path: "/system/principals",
    headers: { "x-system-step-up": stepUp },
    body: { kind: "connector", name: "Example connector", connector_id: ids.b },
  },
  {
    tool: "rename_principal",
    args: {
      principal_id: "principal-1",
      name: "Renamed agent",
      expected_revision: 2,
      reason: "Rename",
      step_up_token: stepUp,
    },
    method: "PATCH",
    path: principal,
    headers: { "x-system-step-up": stepUp },
    body: { name: "Renamed agent", expected_revision: 2, reason: "Rename" },
  },
  {
    tool: "list_machine_credentials",
    args: { principal_id: "principal-1" },
    method: "GET",
    path: `${principal}/machine-credentials`,
  },
  {
    tool: "create_machine_credential",
    args: {
      principal_id: "principal-1",
      name: "Nightly job",
      expires_at: null,
      reason: "Issue",
      step_up_token: stepUp,
    },
    method: "POST",
    path: `${principal}/machine-credentials`,
    headers: { "x-system-step-up": stepUp },
    body: { name: "Nightly job", expires_at: null, reason: "Issue" },
  },
  {
    tool: "revoke_machine_credential",
    args: {
      principal_id: "principal-1",
      credential_id: "credential-1",
      reason: "Rotate",
      step_up_token: stepUp,
    },
    method: "DELETE",
    path: `${principal}/machine-credentials/credential-1`,
    headers: { "x-system-step-up": stepUp },
    body: { reason: "Rotate" },
  },
]
