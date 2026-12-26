import { ids } from "@/mcp/tests/cases/ids"
import { stepUp, type ToolCase } from "@/mcp/tests/support/tool-cases"

const profile = {
  employeeId: "employee-1",
  organizationRevision: 7,
  personRevision: 2,
  effectiveOn: "2026-11-01",
}
const version = {
  organizationId: ids.organization,
  organizationRevision: 7,
  resourceId: null,
  resourceRevision: 0,
  effectiveOn: "2026-11-01",
  effectiveTo: null,
  sourceFingerprint: ids.digest,
}
const organizationProfile = {
  name: "Example",
  representativeName: "Example Representative",
  locale: "en-US",
  timeZone: "UTC",
  fiscalYearStartMonth: 4,
  address: {
    country: "US",
    postalCode: null,
    region: "Example State",
    city: "Example City",
    lines: ["1 Example Street"],
  },
  phone: null,
  version,
  reason: "Update",
}

export const companySelfCases: ReadonlyArray<ToolCase> = [
  { tool: "my_profile_show", args: {}, method: "GET", path: "/company/my-profile" },
  {
    tool: "my_profile_update",
    args: { idempotency_key: "profile-1", phone: "000-0000", profile, reason: "Update" },
    method: "PUT",
    path: "/company/my-profile",
    headers: { "idempotency-key": "profile-1" },
    body: { phone: "000-0000", profile, reason: "Update" },
  },
  { tool: "my_direct_reports", args: {}, method: "GET", path: "/company/my-direct-reports" },
  {
    tool: "my_organization_units",
    args: {},
    method: "GET",
    path: "/company/my-organization-units",
  },
  { tool: "inbox_counts", args: {}, method: "GET", path: "/company/inbox/counts" },
  { tool: "features_list", args: {}, method: "GET", path: "/company/features" },
]

const unit = "/company/units/unit-1"
const team = {
  name: "Launch",
  purpose: "Prepare the launch",
  parent_id: "unit-1",
  private: true,
  undisclosed: false,
  charted: true,
}
const settings = {
  expected_version: 2,
  name: "Launch",
  purpose: "",
  parent_id: null,
  charted: false,
  archived: true,
}

export const companyUnitCases: ReadonlyArray<ToolCase> = [
  { tool: "company_units_list", args: {}, method: "GET", path: "/company/units" },
  { tool: "company_unit_show", args: { unit_id: "unit-1" }, method: "GET", path: unit },
  { tool: "my_unit_access", args: {}, method: "GET", path: "/company/my-unit-access" },
  {
    tool: "company_team_create",
    args: { idempotency_key: "team-1", team },
    method: "POST",
    path: "/company/units",
    headers: { "idempotency-key": "team-1" },
    body: team,
  },
  {
    tool: "company_team_update",
    args: { unit_id: "unit-1", settings },
    method: "PUT",
    path: unit,
    body: settings,
  },
  {
    tool: "company_unit_privacy_update",
    args: { unit_id: "unit-1", private: true },
    method: "PUT",
    path: `${unit}/privacy`,
    body: { private: true },
  },
  {
    tool: "company_team_member_save",
    args: { unit_id: "unit-1", account_id: ids.a, role: "member", records_by_default: true },
    method: "PUT",
    path: `${unit}/members/${ids.a}`,
    body: { role: "member", records_by_default: true },
  },
  {
    tool: "company_team_member_remove",
    args: { unit_id: "unit-1", account_id: ids.a },
    method: "DELETE",
    path: `${unit}/members/${ids.a}`,
  },
  {
    tool: "company_unit_roles_list",
    args: { unit_id: "unit-1" },
    method: "GET",
    path: "/company/unit-roles",
    query: { unit_id: "unit-1" },
  },
  {
    tool: "company_unit_role_save",
    args: { unit_id: "unit-1", role_id: ids.c, step_up_token: stepUp },
    method: "PUT",
    path: `${unit}/roles/${ids.c}`,
    headers: { "x-system-step-up": stepUp },
  },
  {
    tool: "company_unit_role_delete",
    args: { unit_id: "unit-1", role_id: ids.c, step_up_token: stepUp },
    method: "DELETE",
    path: `${unit}/roles/${ids.c}`,
    headers: { "x-system-step-up": stepUp },
  },
]

export const companyAdminCases: ReadonlyArray<ToolCase> = [
  {
    tool: "organization_profile_show",
    args: {},
    method: "GET",
    path: "/company/organization-profile",
  },
  {
    tool: "organization_profile_update",
    args: { idempotency_key: "organization-profile-1", ...organizationProfile },
    method: "PUT",
    path: "/company/organization-profile",
    headers: { "idempotency-key": "organization-profile-1" },
    body: organizationProfile,
  },
  {
    tool: "personnel_action_events_list",
    args: { after_sequence: 10, limit: 5 },
    method: "GET",
    path: "/company/personnel-action-events",
    query: { after_sequence: "10", limit: "5" },
  },
  {
    tool: "personnel_action_requests_list",
    args: { status: "pending" },
    method: "GET",
    path: "/company/personnel-action-requests",
    query: { status: "pending" },
  },
]
