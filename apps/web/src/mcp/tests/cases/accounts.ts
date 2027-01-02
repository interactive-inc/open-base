import { ids } from "@/mcp/tests/cases/ids"
import { stepUp, type ToolCase } from "@/mcp/tests/support/tool-cases"

const account = `/system/accounts/${ids.a}`
const link = {
  organizationId: ids.organization,
  type: "account-employee-link",
  id: "link-1",
  revision: 1,
  state: "active",
  effectiveFrom: "2026-11-01",
  effectiveTo: null,
  attributes: { accountId: ids.a, employeeId: "employee-1" },
}

const pending = { status: "pending", completed_on: null, reference: null }
const recovery = {
  employee_id: "employee-1",
  expected_revision: 0,
  target: { employment_id: "period-1", employment_revision: 2, ends_on: "2026-10-01" },
  owner_employee_id: "employee-2",
  checks: { external_access: pending, property: pending, handover: pending, other: pending },
  reason: "Begin review",
}

export const accountCases: ReadonlyArray<ToolCase> = [
  {
    tool: "get_employee_offboarding",
    args: { employee_id: "employee-1" },
    method: "GET",
    path: "/company/employee-lifecycle/offboarding",
    query: { employee_id: "employee-1" },
  },
  {
    tool: "save_employee_offboarding",
    args: { idempotency_key: ids.a, record: recovery },
    method: "POST",
    path: "/company/employee-lifecycle/offboarding",
    body: recovery,
    headers: { "idempotency-key": ids.a },
  },
  { tool: "list_accounts", args: {}, method: "GET", path: "/system/accounts" },
  { tool: "get_account", args: { account_id: ids.a }, method: "GET", path: account },
  {
    tool: "create_account",
    args: { step_up_token: stepUp },
    method: "POST",
    path: "/system/accounts",
    headers: { "x-system-step-up": stepUp },
  },
  {
    tool: "update_account_status",
    args: { account_id: ids.a, status: "suspended", step_up_token: stepUp },
    method: "PATCH",
    path: account,
    headers: { "x-system-step-up": stepUp },
    body: { status: "suspended" },
  },
  {
    tool: "list_account_identities",
    args: { account_id: ids.a },
    method: "GET",
    path: `${account}/identities`,
  },
  {
    tool: "get_account_identity",
    args: { account_id: ids.a, identity_id: ids.b },
    method: "GET",
    path: `${account}/identities/${ids.b}`,
  },
  {
    tool: "create_account_identity",
    args: {
      account_id: ids.a,
      identity: {
        provider: "oidc",
        subject: "subject-1",
        email: "you@example.com",
        email_verified: true,
      },
      step_up_token: stepUp,
    },
    method: "POST",
    path: `${account}/identities`,
    headers: { "x-system-step-up": stepUp },
    body: {
      provider: "oidc",
      subject: "subject-1",
      email: "you@example.com",
      email_verified: true,
    },
  },
  {
    tool: "delete_account_identity",
    args: { account_id: ids.a, identity_id: ids.b, step_up_token: stepUp },
    method: "DELETE",
    path: `${account}/identities/${ids.b}`,
    headers: { "x-system-step-up": stepUp },
  },
  {
    tool: "create_passkey_enrollment",
    args: { account_id: ids.a, step_up_token: stepUp },
    method: "POST",
    path: `${account}/passkey-enrollments`,
    headers: { "x-system-step-up": stepUp },
  },
  {
    tool: "list_account_role_bindings",
    args: { account_id: ids.a },
    method: "GET",
    path: `${account}/role-bindings`,
  },
  {
    tool: "create_account_role_binding",
    args: { account_id: ids.a, role_id: ids.c, step_up_token: stepUp },
    method: "POST",
    path: `${account}/role-bindings`,
    headers: { "x-system-step-up": stepUp },
    body: { role_id: ids.c, resource: null },
  },
  {
    tool: "delete_account_role_binding",
    args: { account_id: ids.a, binding_id: ids.c, step_up_token: stepUp },
    method: "DELETE",
    path: `${account}/role-bindings/${ids.c}`,
    headers: { "x-system-step-up": stepUp },
  },
  {
    tool: "list_account_directory",
    args: { status: "active", limit: 20 },
    method: "GET",
    path: "/company/account-directory",
    query: { status: "active", limit: "20" },
  },
  {
    tool: "list_ledger_account_employee_links",
    args: { organization_id: ids.organization, id: ["link-1", "link-2"], as_of: "2026-11-01" },
    method: "GET",
    path: "/company/account-employee-links",
    query: { id: ["link-1", "link-2"], as_of: "2026-11-01" },
    headers: { "x-company-organization-id": ids.organization },
  },
  {
    tool: "save_ledger_account_employee_links",
    args: {
      organization_id: ids.organization,
      expected_revision: 3,
      idempotency_key: "link-command-1",
      reason: "Connect the account",
      resources: [link],
    },
    method: "POST",
    path: "/company/account-employee-links",
    headers: {
      "x-company-organization-id": ids.organization,
      "if-match": "3",
      "idempotency-key": "link-command-1",
    },
    body: { reason: "Connect the account", resources: [link] },
  },
]
