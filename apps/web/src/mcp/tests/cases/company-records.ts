import { ids } from "@/mcp/tests/cases/ids"
import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const organization = { "x-company-organization-id": ids.organization }
const command = {
  organization_id: ids.organization,
  expected_revision: 7,
  idempotency_key: "company-command-1",
}
const commandHeaders = { ...organization, "if-match": "7", "idempotency-key": "company-command-1" }
const resource = (type: string, attributes: Record<string, unknown>) => ({
  organizationId: ids.organization,
  type,
  id: `${type}-1`,
  revision: 1,
  state: "active",
  effectiveFrom: "2026-11-01",
  effectiveTo: null,
  attributes,
})
const evidence = [{ context: "company", kind: "document", id: "doc-1", version: "1" }]

function saveCase(tool: string, path: string, type: string, attributes: Record<string, unknown>) {
  const resources = [resource(type, attributes)]
  return {
    tool,
    args: { ...command, reason: "Register", resources },
    method: "POST",
    path,
    headers: commandHeaders,
    body: { reason: "Register", resources },
  } satisfies ToolCase
}

function listCase(tool: string, path: string) {
  return {
    tool,
    args: {
      organization_id: ids.organization,
      organization_revision: 7,
      effective_on: "2026-11-01",
    },
    method: "GET",
    path,
    query: { organization_revision: "7", effective_on: "2026-11-01" },
    headers: organization,
  } satisfies ToolCase
}

export const companyRecordCases: ReadonlyArray<ToolCase> = [
  listCase("list_ledger_employees", "/company/employees"),
  saveCase("save_ledger_employees", "/company/employees", "employee", { personId: "person-1" }),
  {
    ...listCase("list_officer_terms", "/company/officers"),
    args: {
      organization_id: ids.organization,
      kind: "auditor",
      effective_on: "2026-11-01",
      scheduled_end_by: "2027-05-01",
    },
    query: { kind: "auditor", effective_on: "2026-11-01", scheduled_end_by: "2027-05-01" },
  },
  (() => {
    const officer = resource("officer", {
      kind: "auditor",
      holderType: "person",
      personId: "person-1",
      employeeId: null,
      corporateName: null,
      corporateNumber: null,
      outside: true,
      appointedOn: "2026-11-01",
      appointmentResolutionId: null,
      scheduledEndOn: null,
      endedOn: null,
      endReason: null,
      endResolutionId: null,
    })
    const resources = [{ ...officer, revision: 2 }]
    const corrections = [{ type: "officer", id: "officer-1", revision: 2, correctsRevision: 1 }]
    return {
      tool: "save_officer_terms",
      args: { ...command, reason: "Correct", resources, evidenceReferences: evidence, corrections },
      method: "POST",
      path: "/company/officers",
      headers: commandHeaders,
      body: { reason: "Correct", resources, evidenceReferences: evidence, corrections },
    } satisfies ToolCase
  })(),
  listCase("list_ledger_people", "/company/people"),
  saveCase("save_ledger_people", "/company/people", "person", { officialName: "Example Person" }),
  listCase("list_ledger_person_external_accounts", "/company/person-external-accounts"),
  saveCase(
    "save_ledger_person_external_accounts",
    "/company/person-external-accounts",
    "person-external-account",
    { personId: "person-1", provider: "chat", subject: "U0001", workspace: "T0001" },
  ),
  {
    ...listCase("list_ledger_employments", "/company/employments"),
    args: { organization_id: ids.organization, employee_id: "employee-1", include_ended: true },
    query: { employee_id: "employee-1", include_ended: "true" },
  },
  saveCase("save_ledger_employments", "/company/employments", "employment", {
    employeeId: "employee-1",
    status: "ACTIVE",
    employmentType: "FULL_TIME",
  }),
  listCase("get_ledger_profile", "/company/profile"),
  {
    ...saveCase("save_ledger_profile", "/company/profile", "company-profile", {
      displayName: "Example",
      locale: "en-US",
      timeZone: "UTC",
      fiscalYearStartMonth: 4,
    }),
    args: {
      ...command,
      reason: "Register",
      evidenceReferences: evidence,
      resources: [
        resource("company-profile", {
          displayName: "Example",
          locale: "en-US",
          timeZone: "UTC",
          fiscalYearStartMonth: 4,
        }),
      ],
    },
    body: {
      reason: "Register",
      evidenceReferences: evidence,
      resources: [
        resource("company-profile", {
          displayName: "Example",
          locale: "en-US",
          timeZone: "UTC",
          fiscalYearStartMonth: 4,
        }),
      ],
    },
  },
  {
    ...listCase("list_ledger_definitions", "/company/definitions"),
    args: { organization_id: ids.organization, type: "grade", id: "grade-1" },
    query: { id: "grade-1", type: "grade" },
  },
  saveCase("save_ledger_definitions", "/company/definitions", "grade", {
    code: "G1",
    officialName: "Grade 1",
  }),
  listCase("get_ledger_organization_snapshot", "/company/organization-snapshots"),
  {
    ...saveCase(
      "apply_organization_changes",
      "/company/organization-changes",
      "organization-unit",
      {
        code: "UNIT",
      },
    ),
    args: {
      ...command,
      reason: "Register",
      corrections: [{ type: "organization-unit", id: "unit-1", revision: 2, correctsRevision: 1 }],
      resources: [resource("organization-unit", { code: "UNIT" })],
    },
    body: {
      reason: "Register",
      corrections: [{ type: "organization-unit", id: "unit-1", revision: 2, correctsRevision: 1 }],
      resources: [resource("organization-unit", { code: "UNIT" })],
    },
  },
  {
    tool: "list_employment_start_corrections",
    args: { organization_id: ids.organization, employment_id: "employment-1" },
    method: "GET",
    path: "/company/employment-start-corrections",
    query: { employment_id: "employment-1" },
    headers: organization,
  },
  {
    tool: "correct_employment_start",
    args: {
      ...command,
      employmentId: "employment-1",
      correctsRevision: 1,
      startsOn: "2026-10-01",
      reason: "Correct the start date",
      evidenceReferences: evidence,
    },
    method: "POST",
    path: "/company/employment-start-corrections",
    headers: commandHeaders,
    body: {
      employmentId: "employment-1",
      correctsRevision: 1,
      startsOn: "2026-10-01",
      reason: "Correct the start date",
      evidenceReferences: evidence,
    },
  },
  {
    tool: "list_ledger_changes",
    args: { organization_id: ids.organization, limit: 10, resource_type: "employee" },
    method: "GET",
    path: "/company/changes",
    query: { limit: "10", resource_type: "employee" },
    headers: organization,
  },
  {
    tool: "get_ledger_resource_history",
    args: { organization_id: ids.organization, type: "employee", id: "employee-1", limit: 5 },
    method: "GET",
    path: "/company/resource-history/employee/employee-1",
    query: { limit: "5" },
    headers: organization,
  },
  {
    tool: "get_grade_assignment_history",
    args: {
      organization_id: ids.organization,
      employee_id: "employee-1",
      organization_revision: 7,
    },
    method: "GET",
    path: "/company/grade-assignment-history",
    query: { employee_id: "employee-1", organization_revision: "7" },
    headers: organization,
  },
]
