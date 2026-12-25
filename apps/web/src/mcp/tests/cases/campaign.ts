import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const key = crypto.randomUUID()
const campaign = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "Spring calls",
  channel: "call",
  status: "planned",
  starts_on: "2027-04-01",
  ends_on: null,
  parent_id: null,
  owner_employee_id: null,
  note: null,
}

export const campaignCases: ToolCase[] = [
  {
    tool: "campaign_records",
    args: { status: "active", channel: "call", starts_from: "2027-04-01", limit: 10 },
    method: "GET",
    path: "/marketing/campaigns",
    query: { status: "active", channel: "call", starts_from: "2027-04-01", limit: "10" },
  },
  {
    tool: "campaign_save",
    args: { idempotency_key: key, record: campaign },
    method: "POST",
    path: "/marketing/campaigns",
    body: campaign,
    headers: { "idempotency-key": key },
  },
  {
    tool: "campaign_delete",
    args: { id: campaign.id, expected_revision: 1 },
    method: "DELETE",
    path: `/marketing/campaigns/${campaign.id}`,
    query: { expected_revision: "1" },
  },
]
