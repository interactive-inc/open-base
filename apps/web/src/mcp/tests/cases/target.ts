import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const id = crypto.randomUUID()
const target = {
  id,
  expected_revision: 0,
  title: "Orders for the first half",
  scope: { kind: "company" },
  starts_on: "2027-04-01",
  ends_on: "2027-09-30",
  amount_yen: 120000000,
  owner_id: crypto.randomUUID(),
  objective: null,
  visibility: { viewer_ids: [] },
  action: "register",
  reason: "Sales plan",
}
const snapshot = {
  id: crypto.randomUUID(),
  target_id: id,
  target_revision: 1,
  reason: "Mid-period review",
}
const key = crypto.randomUUID()

export const targetCases: ToolCase[] = [
  {
    tool: "list_sales_targets",
    args: { active_on: "2027-05-01", scope: "company" },
    method: "GET",
    path: "/commerce/targets",
    query: { active_on: "2027-05-01", scope: "company" },
  },
  {
    tool: "save_sales_target",
    args: { idempotency_key: key, record: target },
    method: "POST",
    path: "/commerce/targets",
    body: target,
    headers: { "idempotency-key": key },
  },
  {
    tool: "get_sales_target_outlook",
    args: { target_id: id },
    method: "GET",
    path: `/commerce/targets/${id}/outlook`,
  },
  {
    tool: "list_sales_target_snapshots",
    args: { target_id: id },
    method: "GET",
    path: "/commerce/targets/snapshots",
    query: { target_id: id },
  },
  {
    tool: "save_sales_target_snapshot",
    args: { idempotency_key: key, record: snapshot },
    method: "POST",
    path: "/commerce/targets/snapshots",
    body: snapshot,
    headers: { "idempotency-key": key },
  },
  {
    tool: "delete_sales_target",
    args: { id: target.id, expected_revision: 1 },
    method: "DELETE",
    path: `/commerce/targets/${target.id}`,
    query: { expected_revision: "1" },
  },
  {
    tool: "delete_sales_target_snapshot",
    args: { id: snapshot.id, expected_revision: 1 },
    method: "DELETE",
    path: `/commerce/targets/snapshots/${snapshot.id}`,
    query: { expected_revision: "1" },
  },
]
