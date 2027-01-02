import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { zApplicationWorkflow } from "@/api/http/application-templates/application-workflow.schema"
import { apiRequest } from "@/mcp/lib/api-request"

const uuid = z.uuid().lowercase()
const reason = z.string().trim().min(1).max(3000)
const goal = z.strictObject({
  id: uuid,
  title: z.string().trim().min(1).max(500),
  success_criteria: z.string().trim().min(1).max(3000),
  weight: z.number().int().min(1).max(100),
  section_key: z
    .string()
    .regex(/^[a-z][a-z0-9_-]{0,49}$/)
    .optional(),
})
const assessment = z.strictObject({
  goal_id: uuid,
  score: z.number().int().min(0).max(100),
  comment: reason,
})
const common = { expected_revision: z.number().int().positive(), reason }
const command = z.discriminatedUnion("operation", [
  z.strictObject({
    ...common,
    operation: z.literal("revise_goals"),
    goals: z.array(goal).min(1).max(20),
  }),
  z.strictObject({
    ...common,
    operation: z.literal("self_evaluate"),
    assessments: z
      .array(assessment.extend({ actual: reason }))
      .min(1)
      .max(20),
  }),
  z.strictObject({ ...common, operation: z.literal("reopen_goals") }),
  z.strictObject({ ...common, operation: z.literal("submit_goals") }),
  z.strictObject({ ...common, operation: z.literal("submit_evaluation") }),
  z.strictObject({ ...common, operation: z.literal("cancel") }),
])
const page = {
  limit: z.number().int().min(1).max(100).optional(),
  offset: z.number().int().min(0).optional(),
}
const result = (value: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }],
})
const read = { readOnlyHint: true, destructiveHint: false, idempotentHint: true }
const write = { readOnlyHint: false, destructiveHint: false, idempotentHint: true }

/** 評価の操作を公開する。判断者や所有者を引数から指定させずAPIの本人認証を使う。 */
export function registerReviewTools(server: McpServer) {
  server.registerTool(
    "list_review_cycles",
    {
      description:
        "List review periods and their fixed approval procedure references. Requires review:read.",
      inputSchema: page,
      annotations: read,
    },
    async (args) => result(await apiRequest("/talent/reviews/cycles", { query: args })),
  )
  server.registerTool(
    "get_review_cycle",
    {
      description:
        "Read a review period and the complete frozen goal and evaluation approval workflows, including return/reject policy. Set progress=true with review:manage to get aggregate progress only. Includes people without a sheet. Uses the fixed roster if set, otherwise employees active on the company date bounded by cycle start and end. Returned and rejected submissions require resubmission. No employee identities or reviews are returned in progress mode.",
      inputSchema: { cycle_id: uuid, progress: z.boolean().optional() },
      annotations: read,
    },
    async ({ cycle_id, progress }) =>
      result(
        await apiRequest(`/talent/reviews/cycles/${cycle_id}`, {
          query: progress ? { progress } : {},
        }),
      ),
  )
  server.registerTool(
    "create_review_cycle",
    {
      description:
        "Create an immutable review period, evaluation sections/weights/score scale, and separate goal/evaluation approval workflows. Requires review:manage. Set target_employee_ids to freeze up to 500 currently active employees and limit sheets to them. Omit to allow any active employee. Omitted workflows use the employee's current direct manager with return for corrections. Reuse the same idempotency_key when retrying the same request. Requires explicit user intent.",
      inputSchema: {
        id: uuid,
        name: z.string().trim().min(1).max(200),
        starts_on: z.iso.date(),
        ends_on: z.iso.date(),
        target_employee_ids: z
          .array(z.string().regex(/^\S{1,128}$/))
          .min(1)
          .max(500)
          .refine((ids) => new Set(ids).size === ids.length)
          .optional(),
        evaluation_policy: z
          .strictObject({
            version: z.literal(1),
            scale: z
              .array(
                z.strictObject({
                  value: z.number().int().min(0).max(100),
                  label: z.string().trim().min(1).max(200),
                }),
              )
              .min(2)
              .max(20),
            sections: z
              .array(
                z.strictObject({
                  key: z.string().regex(/^[a-z][a-z0-9_-]{0,49}$/),
                  name: z.string().trim().min(1).max(200),
                  weight: z.number().int().min(1).max(100),
                }),
              )
              .min(1)
              .max(10),
          })
          .optional(),
        reason,
        goal_workflow: zApplicationWorkflow.optional(),
        evaluation_workflow: zApplicationWorkflow.optional(),
        idempotency_key: uuid,
      },
      annotations: write,
    },
    async ({ idempotency_key, ...body }) =>
      result(
        await apiRequest("/talent/reviews/cycles", {
          method: "POST",
          idempotencyKey: idempotency_key,
          json: body,
        }),
      ),
  )
  server.registerTool(
    "list_review_sheets",
    {
      description:
        "List my review sheets or scope=inbox for requests I am currently qualified to decide. scope=all requires review:read:all. Results are paginated.",
      inputSchema: {
        ...page,
        cycle_id: uuid.optional(),
        scope: z.enum(["mine", "all", "inbox"]).optional(),
      },
      annotations: read,
    },
    async (args) => result(await apiRequest("/talent/reviews/sheets", { query: args })),
  )
  server.registerTool(
    "create_review_sheet",
    {
      description:
        "Create my goal sheet for a review period. Goal IDs are stable UUIDs; weights must total 100 within each evaluation section before submission. The authenticated employee is the owner. Reuse idempotency_key on retry. Requires explicit user intent.",
      inputSchema: {
        id: uuid,
        cycle_id: uuid,
        goals: z.array(goal).max(20),
        reason,
        idempotency_key: uuid,
      },
      annotations: write,
    },
    async ({ idempotency_key, ...body }) =>
      result(
        await apiRequest("/talent/reviews/sheets", {
          method: "POST",
          idempotencyKey: idempotency_key,
          json: body,
        }),
      ),
  )
  server.registerTool(
    "get_review_sheet",
    {
      description:
        "Read a review sheet, its revision, and its current decision_target. Owners, current qualified reviewers, and authorized company-wide readers can access it. Approve, return and reject are done by a person in the browser; use get_decision_url to get the page.",
      inputSchema: { sheet_id: uuid },
      annotations: read,
    },
    async ({ sheet_id }) => result(await apiRequest(`/talent/reviews/sheets/${sheet_id}`)),
  )
  server.registerTool(
    "get_review_sheet_history",
    {
      description:
        "Read immutable review history with reasons, actor chain, ratings and frozen snapshots. Uses the same current read authorization as the sheet.",
      inputSchema: { sheet_id: uuid, ...page },
      annotations: read,
    },
    async ({ sheet_id, ...query }) =>
      result(await apiRequest(`/talent/reviews/sheets/${sheet_id}/history`, { query })),
  )
  server.registerTool(
    "run_review_sheet_command",
    {
      description:
        "Revise goals, record self-assessment, submit goals/evaluation, or cancel. Requires explicit user intent. Use expected_revision from a fresh read. This tool does not accept decisions: approve, return and reject are done by a person in the browser, and get_decision_url returns the page to open. Approved goals require explicit reopen_goals before amendment; this invalidates the active goal approval and clears self-assessment, so revised goals must be approved again. Finalized sheets cannot be rewritten. Reuse the same idempotency_key for retries; after a 409 read again and confirm the changed content before a new command.",
      inputSchema: { sheet_id: uuid, idempotency_key: uuid, command },
      annotations: write,
    },
    async ({ sheet_id, idempotency_key, command }) =>
      result(
        await apiRequest(`/talent/reviews/sheets/${sheet_id}/commands`, {
          method: "POST",
          idempotencyKey: idempotency_key,
          json: command,
        }),
      ),
  )
}
