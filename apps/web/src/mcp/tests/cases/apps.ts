import { stepUp, type ToolCase } from "@/mcp/tests/support/tool-cases"

const command = {
  appId: "library",
  action: "close",
  commandId: "return1",
  reason: "Returned",
  version: 1,
  collectionId: "loans",
  recordId: "loan1",
  revision: 1,
}
const query = { appId: "library", collectionId: "books" }
const revoke = {
  appId: "library",
  action: "revoke",
  reason: "Expired",
  grantId: "fb1a2953-9c4b-4c46-a906-9fa25ad30251",
}
const cancel = { action: "revoke", appId: "library", exceptionId: revoke.grantId, reason: "done" }
export const appCases: readonly ToolCase[] = [
  {
    tool: "apps_history_exception",
    args: { command: cancel, step_up_token: stepUp },
    method: "POST",
    path: "/apps/collections/exceptions",
    body: cancel,
    headers: { "x-system-step-up": stepUp },
  },
  {
    tool: "apps_agent_grant",
    args: { command: revoke, step_up_token: stepUp },
    method: "POST",
    path: "/apps/collections/grants",
    body: revoke,
    headers: { "x-system-step-up": stepUp },
  },
  {
    tool: "apps_inspect",
    args: { query: { view: "catalog" } },
    method: "POST",
    path: "/apps/collections/inspect",
    body: { view: "catalog", limit: 20 },
  },
  {
    tool: "apps_change",
    args: { command },
    method: "POST",
    path: "/apps/collections",
    body: command,
  },
  {
    tool: "apps_search",
    args: { query },
    method: "POST",
    path: "/apps/collections/search",
    body: { ...query, state: "active", filters: [], limit: 50, offset: 0 },
  },
]
