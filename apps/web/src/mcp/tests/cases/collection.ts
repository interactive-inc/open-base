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
const pending = {
  action: "pending",
  appId: "library",
  reason: "Review",
  status: "expired",
  collectionId: "books",
  limit: 5,
  after: { expiresAt: 1770000000000, exceptionId: revoke.grantId },
}
export const collectionCases: readonly ToolCase[] = [
  {
    tool: "collection_history_exception",
    args: { command: pending, step_up_token: stepUp },
    method: "POST",
    path: "/app/collections/exceptions",
    body: pending,
    headers: { "x-system-step-up": stepUp },
  },
  {
    tool: "collection_history_exception",
    args: { command: cancel, step_up_token: stepUp },
    method: "POST",
    path: "/app/collections/exceptions",
    body: cancel,
    headers: { "x-system-step-up": stepUp },
  },
  {
    tool: "collection_agent_grant",
    args: { command: revoke, step_up_token: stepUp },
    method: "POST",
    path: "/app/collections/grants",
    body: revoke,
    headers: { "x-system-step-up": stepUp },
  },
  {
    tool: "collection_inspect",
    args: { query: { view: "catalog" } },
    method: "POST",
    path: "/app/collections/inspect",
    body: { view: "catalog", limit: 20 },
  },
  {
    tool: "collection_change",
    args: { command },
    method: "POST",
    path: "/app/collections",
    body: command,
  },
  {
    tool: "collection_search",
    args: { query },
    method: "POST",
    path: "/app/collections/search",
    body: { ...query, state: "active", filters: [], limit: 50, offset: 0 },
  },
]
