import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const key = crypto.randomUUID()
const campaign = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "Spring notices",
  channel: "fax",
  status: "planned",
  starts_on: "2027-04-01",
  ends_on: null,
  parent_id: null,
  owner_employee_id: null,
  note: null,
}

const member = {
  campaign_id: campaign.id,
  type: "lead",
  id: crypto.randomUUID(),
  expected_revision: 1,
  status: "working",
  responded_on: null,
  assignee_employee_id: null,
}
const addition = {
  campaign_id: campaign.id,
  assignee_employee_id: null,
  leads: { unassigned: true, region: "Tokyo" },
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
  {
    tool: "campaign_summary",
    args: { campaign_ids: [campaign.id] },
    method: "GET",
    path: "/marketing/campaigns/summaries",
    query: { campaign_id: campaign.id },
  },
  {
    tool: "campaign_member_records",
    args: { member: { type: "lead", id: member.id }, status: "pending", limit: 10 },
    method: "GET",
    path: "/marketing/campaigns/members",
    query: { member: `lead:${member.id}`, status: "pending", limit: "10" },
  },
  {
    tool: "campaign_member_add",
    args: { idempotency_key: key, addition },
    method: "POST",
    path: "/marketing/campaigns/members/additions",
    body: addition,
    headers: { "idempotency-key": key },
  },
  {
    tool: "campaign_member_save",
    args: { idempotency_key: key, record: member },
    method: "POST",
    path: "/marketing/campaigns/members",
    body: member,
    headers: { "idempotency-key": key },
  },
  {
    tool: "campaign_member_delete",
    args: { campaign_id: campaign.id, type: "lead", id: member.id, expected_revision: 1 },
    method: "DELETE",
    path: `/marketing/campaigns/${campaign.id}/members/lead/${member.id}`,
    query: { expected_revision: "1" },
  },
]
