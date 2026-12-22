import type { ToolCase } from "@/mcp/tests/support/tool-cases"

export const routineCases: ToolCase[] = [
  {
    tool: "routine_replace_definition",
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
