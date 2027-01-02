import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { registerApiTool } from "@/mcp/lib/api-tool"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { segment } from "@/mcp/lib/segment"
import { positiveIntText } from "@/lib/positive-int-text"
import { intentNote } from "@/mcp/lib/intent-note"
import { numericText } from "@/mcp/lib/numeric-text"

const applicationId = positiveIntText.describe("Application request number")
const templateCode = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/)
  .describe("Application template code")
const payload = z
  .record(z.string(), z.unknown())
  .describe("Form values matching the template's field schema")
const page = { limit: numericText.optional(), offset: numericText.optional() }
const templateBody = {
  name: z.string().min(1).max(500),
  category: z.string().min(1).max(200),
  description: z.string().max(3_000).nullable().optional(),
  schema_json: z.record(z.string(), z.unknown()).describe("Field schema of the form"),
  approver_roles: z.array(z.string().max(100)).max(20).optional(),
}
const decisionNote =
  "Approve and reject are done by a person in the browser; use get_decision_url for the page."

/** 申請の参照・提出・取下げ・再提出、申請書式と承認経路、承認の委任、経路の修復を扱う。判断はしない。 */
export function registerApplicationTools(server: McpServer) {
  registerApiTool(server, {
    name: "list_application_templates",
    description:
      "List application templates with procedure revisions and completion operation keys. Use get_application_template for input schemas.",
    annotations: toolAnnotations.readOnly,
    input: { category: z.string().optional().describe("Filter by template category") },
    request: ({ category }) => ({ path: "/company/application-templates", query: { category } }),
  })
  registerApiTool(server, {
    name: "submit_application",
    description: `Submit an application request using the template's input schema. ${intentNote}`,
    annotations: toolAnnotations.write,
    input: {
      template_code: z.string().describe("Template code to submit against"),
      payload,
      idempotency_key: z
        .uuid()
        .lowercase()
        .optional()
        .describe("New UUID; reuse it when retrying to get the same application back"),
    },
    request: ({ template_code, payload, idempotency_key }) => ({
      path: "/company/application-requests",
      method: "POST",
      json: { template_code, payload },
      idempotencyKey: idempotency_key,
    }),
  })
  registerApiTool(server, {
    name: "search_applications",
    description: "List my own application requests.",
    annotations: toolAnnotations.readOnly,
    input: {
      status: z.string().optional().describe("Filter by status (e.g. pending, approved, rejected)"),
    },
    request: ({ status }) => ({ path: "/company/application-requests", query: { status } }),
  })
  registerApiTool(server, {
    name: "list_inbox_applications",
    description: `List application requests waiting for my approval. ${decisionNote}`,
    annotations: toolAnnotations.readOnly,
    input: {
      sort: z.enum(["created_at_asc", "created_at_desc"]).optional(),
      limit: z.number().int().min(1).max(100).optional(),
      offset: z.number().int().min(0).max(2147483647).optional(),
    },
    request: (query) => ({ path: "/company/application-requests/inbox", query }),
  })
  registerApiTool(server, {
    name: "get_application",
    description:
      "Get an application request by number, including its payload and approval history. Pass version to read what was submitted before a resubmission; decision_target.proposal_version is the version you are reading.",
    annotations: toolAnnotations.readOnly,
    input: {
      application_id: applicationId,
      version: positiveIntText.optional().describe("Earlier version; the latest when omitted"),
    },
    request: ({ application_id, version }) => ({
      path: `/company/application-requests/${segment(application_id)}`,
      query: { version },
    }),
  })
  registerApiTool(server, {
    name: "list_all_applications",
    description:
      "List every application request for audit and administration. Requires application:read:all. Omit include unless the submitted contents are needed. With include=payload use a smaller page if the reply exceeds 900000 bytes.",
    annotations: toolAnnotations.readOnly,
    input: {
      status: z.enum(["pending", "approved", "rejected"]).optional(),
      include: z.literal("payload").optional(),
      applicant_id: z
        .string()
        .regex(/^\S{1,128}$/)
        .optional(),
      template_code: z.string().optional(),
      from: z.string().optional(),
      to: z.string().optional(),
      sort: z.string().optional(),
      ...page,
    },
    request: (query) => ({ path: "/company/application-requests/admin", query }),
  })
  registerApiTool(server, {
    name: "list_my_applications",
    description: "List application requests I submitted, newest first.",
    annotations: toolAnnotations.readOnly,
    input: page,
    request: (query) => ({ path: "/company/application-requests/me", query }),
  })
  registerApiTool(server, {
    name: "withdraw_application",
    description: `Withdraw my application request while it is waiting for a decision, including personnel action and personal data erasure requests. The decision history is kept. ${intentNote}`,
    annotations: toolAnnotations.destructive,
    input: { application_id: applicationId },
    request: ({ application_id }) => ({
      path: `/company/application-requests/${segment(application_id)}`,
      method: "DELETE",
    }),
  })
  registerApiTool(server, {
    name: "resubmit_application",
    description: `Resubmit my returned application request with corrected values. ${intentNote} ${decisionNote}`,
    annotations: toolAnnotations.write,
    input: { application_id: applicationId, payload },
    request: ({ application_id, payload }) => ({
      path: `/company/application-requests/${segment(application_id)}/resubmit`,
      method: "POST",
      json: { payload },
    }),
  })
  registerApiTool(server, {
    name: "list_application_workflow_repairs",
    description:
      "List application requests whose current approval step has no qualified candidate. Requires workflow audit and template management permissions.",
    annotations: toolAnnotations.readOnly,
    input: page,
    request: (query) => ({ path: "/company/application-requests/workflow-repairs", query }),
  })
  registerApiTool(server, {
    name: "reassign_application_workflow_step",
    description: `Assign new candidate employees to the current approval step of a stuck application request. This does not decide the request. ${intentNote}`,
    annotations: toolAnnotations.write,
    input: {
      application_id: applicationId,
      candidate_employee_ids: z
        .array(z.string().regex(/^\S{1,128}$/))
        .min(1)
        .max(20),
      required_approvals: z.number().int().positive().max(20).optional(),
      reason: z.string().trim().min(1).max(1_000),
    },
    request: ({ application_id, ...body }) => ({
      path: `/company/application-requests/${segment(application_id)}/reassign-workflow-step`,
      method: "POST",
      json: body,
    }),
  })
  registerApiTool(server, {
    name: "get_application_template",
    description:
      "Read a template, its field schema and completion_operation_key (null for no operation). Use code@revision for procedure settings.",
    annotations: toolAnnotations.readOnly,
    input: { code: templateCode },
    request: ({ code }) => ({ path: `/company/application-templates/${segment(code)}` }),
  })
  registerApiTool(server, {
    name: "create_application_template",
    description: `Create an application template. Pair personnel_action_request with company.personnel-action.apply and configure a rejection-only workflow. Requires application_template:manage. ${intentNote}`,
    annotations: toolAnnotations.write,
    input: {
      code: z.string().min(1).max(200),
      ...templateBody,
      completion_operation_key: z
        .enum(["system.attachment.erase", "company.personnel-action.apply"])
        .optional(),
    },
    request: (body) => ({ path: "/company/application-templates", method: "POST", json: body }),
  })
  registerApiTool(server, {
    name: "update_application_template",
    description: `Replace an application template's name, category, description and field schema. Requires application_template:manage. ${intentNote}`,
    annotations: toolAnnotations.write,
    input: {
      code: templateCode,
      ...templateBody,
      completion_operation_key: z.literal("company.personnel-action.apply").optional(),
    },
    request: ({ code, ...body }) => ({
      path: `/company/application-templates/${segment(code)}`,
      method: "PUT",
      json: body,
    }),
  })
  registerApiTool(server, {
    name: "delete_application_template",
    description: `Delete an application template. Requires application_template:manage. ${intentNote}`,
    annotations: toolAnnotations.destructive,
    input: { code: templateCode },
    request: ({ code }) => ({
      path: `/company/application-templates/${segment(code)}`,
      method: "DELETE",
    }),
  })
  registerApiTool(server, {
    name: "get_application_template_workflow",
    description:
      "Read the approval workflow. Use revision (0 if null) for expected_revision when saving, and procedure_revision for procedure settings. Requires application_template:manage.",
    annotations: toolAnnotations.readOnly,
    input: { code: templateCode },
    request: ({ code }) => ({ path: `/company/application-templates/${segment(code)}/workflow` }),
  })
  registerApiTool(server, {
    name: "save_application_template_workflow",
    description: `Replace the approval workflow of an application template using the workflow revision (0 if null) as expected_revision. The result includes the new procedure_revision for procedure settings. Steps use the shape returned by get_application_template_workflow (key, name, approvers, approval_mode, conditions, rejection_behavior, ...); the API validates them. Set exclude_prior_deciders on a step to keep everyone who decided an earlier step, and whoever they decided for, from deciding it too. Requires application_template:manage. ${intentNote} After a revision conflict read again.`,
    annotations: toolAnnotations.write,
    input: {
      code: templateCode,
      expected_revision: z.number().int().nonnegative(),
      steps: z.array(z.record(z.string(), z.unknown())).min(1).max(20),
    },
    request: ({ code, expected_revision, steps }) => ({
      path: `/company/application-templates/${segment(code)}/workflow`,
      method: "PUT",
      json: { version: 1, steps, expected_revision },
    }),
  })
  registerApiTool(server, {
    name: "list_approval_delegations",
    description: "List approval delegations where I am the delegator or the delegate.",
    annotations: toolAnnotations.readOnly,
    input: {},
    request: () => ({ path: "/company/approval-delegations" }),
  })
  registerApiTool(server, {
    name: "create_approval_delegation",
    description: `Delegate my own decisions to an active employee for a period. Optionally limit to one template or to one application and version. Use application.number and application.version from id and decision_target.proposal_version. ${intentNote}`,
    annotations: toolAnnotations.write,
    input: {
      delegate_employee_code: z.string().min(1).max(64),
      application: z
        .strictObject({ number: z.number().int().positive(), version: z.number().int().positive() })
        .optional(),
      template_code: z.string().min(1).max(64).nullable().default(null),
      starts_at: z.iso.datetime({ offset: true }),
      ends_at: z.iso.datetime({ offset: true }),
    },
    request: (body) => ({ path: "/company/approval-delegations", method: "POST", json: body }),
  })
  registerApiTool(server, {
    name: "revoke_approval_delegation",
    description: `Revoke an approval delegation I created. ${intentNote}`,
    annotations: toolAnnotations.destructive,
    input: { delegation_id: positiveIntText.describe("Approval delegation number") },
    request: ({ delegation_id }) => ({
      path: `/company/approval-delegations/${segment(delegation_id)}`,
      method: "DELETE",
    }),
  })
}
