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

export const routineCases: ToolCase[] = [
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
