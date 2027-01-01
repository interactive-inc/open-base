import { testToolCases, stepUp } from "@/mcp/tests/support/tool-cases"

/** 汎用の呼び出しでも、Companyの会社ID・期待版とSystemの再認証トークンを送れる。 */
testToolCases("request_foundation_api forwards organization, if-match and step-up headers", [
  {
    tool: "request_foundation_api",
    args: {
      path: "/company/resource-history/person/person:example",
      organization_id: "organization",
      query: { limit: 3 },
    },
    method: "GET",
    path: "/company/resource-history/person/person%3Aexample",
    headers: { "x-company-organization-id": "organization" },
    query: { limit: ["3"] },
    rejectedArgs: [
      { path: "/company/resource-history/person/%2E%2E" },
      { path: "/company/resource-history/person/a%2Fb" },
      { path: "/company/application-requests/12/%61pprove", method: "POST" },
      { path: "/system/%73tep-up-grants", method: "POST" },
    ],
  },
  {
    tool: "request_foundation_api",
    args: { path: "/company/resource-history/person/person%3Aexample" },
    method: "GET",
    path: "/company/resource-history/person/person%3Aexample",
  },
  {
    tool: "request_foundation_api",
    args: {
      path: "/company/organization-units",
      method: "POST",
      body: { reason: "Register" },
      idempotency_key: "unit-command-1",
      organization_id: "example-organization",
      if_match: "4",
    },
    method: "POST",
    path: "/company/organization-units",
    headers: {
      "x-company-organization-id": "example-organization",
      "if-match": "4",
      "idempotency-key": "unit-command-1",
    },
    body: { reason: "Register" },
  },
  {
    tool: "request_foundation_api",
    args: { path: "/system/batch-jobs", step_up_token: stepUp },
    method: "GET",
    path: "/system/batch-jobs",
    headers: { "x-system-step-up": stepUp },
    optionalStepUp: true,
  },
])
