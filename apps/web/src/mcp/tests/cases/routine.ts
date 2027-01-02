import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const definition = {
  slug: "monthly-report",
  expected_revision: 0,
  name: "Monthly report",
  description: "",
  tags: [],
  agent_id: null,
  owner_employee_id: "EMP/1:社員",
  external_app_id: null,
  document_reference: null,
  execution_note: "",
  status: "active",
  reason: "Register",
}

const report = {
  definition_id: "00000000-0000-4000-8000-000000000001",
  definition_revision: 1,
  host_id: "00000000-0000-4000-8000-000000000002",
  instance_id: "00000000-0000-4000-8000-000000000003",
  sequence: 1,
  state: "ready",
  applied_revision: null,
}
const period = { since: "2026-01-01T00:00:00.000Z", until: "2026-02-01T00:00:00.000Z" }

export const routineCases: ToolCase[] = [
  {
    tool: "report_agent_heartbeat",
    args: { report },
    method: "POST",
    path: "/work/routines/heartbeats",
    body: report,
    rejectedArgs: [
      { report: { ...report, sequence: 0 } },
      { report: { ...report, account_id: "another" } },
    ],
  },
  {
    tool: "list_agent_heartbeats",
    args: { slug: "monthly-report" },
    method: "GET",
    path: "/work/routines/heartbeats",
    query: { slug: "monthly-report", limit: "50", offset: "0" },
  },
  {
    tool: "get_work_run_statistics",
    args: period,
    method: "GET",
    path: "/work/routines/statistics",
    query: period,
  },
  {
    tool: "save_work_definition",
    args: { definition },
    method: "POST",
    path: "/work/routines/definitions",
    body: definition,
    rejectedArgs: [{ definition: { ...definition, owner_employee_id: "EMP 1" } }],
  },
  {
    tool: "replace_work_definition",
    args: {
      slug: "example-old",
      expected_revision: 2,
      target_slug: "example-new",
      target_expected_revision: 3,
    },
    method: "POST",
    path: "/work/routines/definitions/example-old/replacement",
    body: { expected_revision: 2, target_slug: "example-new", target_expected_revision: 3 },
  },
]
