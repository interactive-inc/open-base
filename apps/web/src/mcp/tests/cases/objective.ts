import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const id = crypto.randomUUID()
const indicatorId = crypto.randomUUID()
const objective = {
  id,
  expected_revision: 0,
  level: "company",
  title: "Promote women into management",
  description: "",
  organization_id: crypto.randomUUID(),
  owner_id: crypto.randomUUID(),
  starts_on: "2027-04-01",
  ends_on: "2030-03-31",
  parent: null,
  visibility: { organization: false, viewer_ids: [] },
  action: "register",
  reason: "Action plan",
}
const indicator = {
  id: indicatorId,
  expected_revision: 0,
  objective_id: id,
  name: "Share of women in management",
  definition: "Women among section managers and above",
  unit: "%",
  method: "Headcount on the last day of the fiscal year",
  scale: 1,
  target: "30.0",
  action: "define",
  reason: "Action plan",
}
const measurement = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  indicator_id: indicatorId,
  indicator_revision: 1,
  measured_on: "2027-04-30",
  value: "18.5",
  evidence: "Headcount report",
  source: { kind: "manual" },
  action: "record",
  reason: "Fiscal year figure",
}
const key = crypto.randomUUID()

export const objectiveCases: ToolCase[] = [
  {
    tool: "list_objectives",
    args: { active_on: "2027-05-01", limit: 10 },
    method: "GET",
    path: "/goal/objectives",
    query: { active_on: "2027-05-01", limit: "10" },
  },
  {
    tool: "save_objective",
    args: { idempotency_key: key, record: objective },
    method: "POST",
    path: "/goal/objectives",
    body: objective,
    headers: { "idempotency-key": key },
  },
  {
    tool: "list_objective_indicators",
    args: { objective_id: id },
    method: "GET",
    path: "/goal/objectives/indicators",
    query: { objective_id: id },
  },
  {
    tool: "save_objective_indicator",
    args: { idempotency_key: key, record: indicator },
    method: "POST",
    path: "/goal/objectives/indicators",
    body: indicator,
    headers: { "idempotency-key": key },
  },
  {
    tool: "list_objective_measurements",
    args: { indicator_id: indicatorId, from: "2027-04-01" },
    method: "GET",
    path: "/goal/objectives/measurements",
    query: { indicator_id: indicatorId, from: "2027-04-01" },
  },
  {
    tool: "save_objective_measurement",
    args: { idempotency_key: key, record: measurement },
    method: "POST",
    path: "/goal/objectives/measurements",
    body: measurement,
    headers: { "idempotency-key": key },
  },
  ...(
    [
      ["delete_objective", "/goal/objectives", id],
      ["delete_objective_indicator", "/goal/objectives/indicators", indicatorId],
      ["delete_objective_measurement", "/goal/objectives/measurements", measurement.id],
    ] as const
  ).map(([tool, path, target]) => ({
    tool,
    args: { id: target, expected_revision: 2 },
    method: "DELETE" as const,
    path: `${path}/${target}`,
    query: { expected_revision: "2" },
  })),
]
