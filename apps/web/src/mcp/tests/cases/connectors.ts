import { ids } from "@/mcp/tests/cases/ids"
import { stepUp, type ToolCase } from "@/mcp/tests/support/tool-cases"

const connector = {
  id: ids.a,
  key: "example",
  name: "Example",
  direction: "outbound",
  transport: "api",
}

export const connectorCases: ReadonlyArray<ToolCase> = [
  { tool: "connectors_list", args: {}, method: "GET", path: "/system/connectors" },
  {
    tool: "connectors_create",
    args: { ...connector, step_up_token: stepUp },
    method: "POST",
    path: "/system/connectors",
    headers: { "x-system-step-up": stepUp },
    body: connector,
  },
  {
    tool: "connectors_update",
    args: {
      connector_id: ids.a,
      name: "Example",
      status: "disabled",
      expected_revision: 1,
      reason: "Pause",
      step_up_token: stepUp,
    },
    method: "PATCH",
    path: `/system/connectors/${ids.a}`,
    headers: { "x-system-step-up": stepUp },
    body: { name: "Example", status: "disabled", expected_revision: 1, reason: "Pause" },
  },
]
