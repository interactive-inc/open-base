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
const probability = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  starts_on: "2027-04-01",
  ends_on: "2027-09-30",
  rates: { lead: 10, qualified: 40, negotiating: 70 },
  action: "define",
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
    tool: "target_records",
    args: { active_on: "2027-05-01", scope: "company" },
    method: "GET",
    path: "/commerce/targets",
    query: { active_on: "2027-05-01", scope: "company" },
  },
  {
    tool: "target_save",
    args: { idempotency_key: key, record: target },
    method: "POST",
    path: "/commerce/targets",
    body: target,
    headers: { "idempotency-key": key },
  },
  {
    tool: "target_probability_records",
    args: { active_on: "2027-05-01" },
    method: "GET",
    path: "/commerce/targets/probabilities",
    query: { active_on: "2027-05-01" },
  },
  {
    tool: "target_probability_save",
    args: { idempotency_key: key, record: probability },
    method: "POST",
    path: "/commerce/targets/probabilities",
    body: probability,
    headers: { "idempotency-key": key },
  },
  {
    tool: "target_outlook",
    args: { target_id: id },
    method: "GET",
    path: `/commerce/targets/${id}/outlook`,
  },
  {
    tool: "target_snapshot_records",
    args: { target_id: id },
    method: "GET",
    path: "/commerce/targets/snapshots",
    query: { target_id: id },
  },
  {
    tool: "target_snapshot_save",
    args: { idempotency_key: key, record: snapshot },
    method: "POST",
    path: "/commerce/targets/snapshots",
    body: snapshot,
    headers: { "idempotency-key": key },
  },
  {
    tool: "target_delete",
    args: { id: target.id, expected_revision: 1 },
    method: "DELETE",
    path: `/commerce/targets/${target.id}`,
    query: { expected_revision: "1" },
  },
  {
    tool: "target_probability_delete",
    args: { id: probability.id, expected_revision: 1 },
    method: "DELETE",
    path: `/commerce/targets/probabilities/${probability.id}`,
    query: { expected_revision: "1" },
  },
  {
    tool: "target_snapshot_delete",
    args: { id: snapshot.id, expected_revision: 1 },
    method: "DELETE",
    path: `/commerce/targets/snapshots/${snapshot.id}`,
    query: { expected_revision: "1" },
  },
]
