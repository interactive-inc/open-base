import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { employeeRecoveryInput } from "@/api/http/company/employee-recovery-input"
import { registerApiTool } from "@/mcp/lib/api-tool"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { segment } from "@/mcp/lib/segment"
import { idempotencyKey } from "@/mcp/lib/idempotency-key"
import { intentNote } from "@/mcp/lib/intent-note"
import { numericText } from "@/mcp/lib/numeric-text"
import { organizationId } from "@/mcp/lib/organization-id"
import { stepUpNote } from "@/mcp/lib/step-up-note"
import { stepUpToken } from "@/mcp/lib/step-up-token"
import { companyListQuery } from "@/mcp/lib/company-list-query"
import { withIds } from "@/mcp/lib/with-ids"

/** Companyの書き込みが前提にする会社版。`if-match` で送る。 */
const expectedRevision = z
  .number()
  .int()
  .nonnegative()
  .max(Number.MAX_SAFE_INTEGER - 1)
  .describe("Company organization revision you read before writing (sent as if-match)")

const accountId = z.uuid().lowercase().describe("System Account ID")
const email = z.string().trim().toLowerCase().email().min(3).max(254)
const resourceType = z
  .string()
  .min(3)
  .max(100)
  .regex(/^[a-z][a-z0-9_]*(?::[a-z][a-z0-9_]*)+$/)

/** System Account・Identity・Role binding と、Company の Account 対応を扱う。パスワードは受け取らない。 */
export function registerAccountTools(server: McpServer) {
  registerApiTool(server, {
    name: "get_employee_offboarding",
    description:
      "Find the employee with list_ledger_employees, then check access, delegations, property and handover. Only offboarding_complete means both ledgers and manual checks are clear. Use save_employee_offboarding with recovery_target and recovery_revision to record follow-up. Pass next_history_before as history_before for older reviews.",
    annotations: toolAnnotations.readOnly,
    input: {
      employee_id: z.string().regex(/^\S{1,128}$/),
      history_before: z.number().int().positive().optional(),
    },
    request: (query) => ({
      path: "/company/employee-lifecycle/offboarding",
      query,
    }),
  })
  registerApiTool(server, {
    name: "save_employee_offboarding",
    description: `Record or correct retirement follow-up, including a replacement owner. ${intentNote} Read get_employee_offboarding first. Copy recovery_target into target and recovery_revision into expected_revision. Use an active owner. Check external access including software, property, project and case handover and other duties. Pending needs null completed_on. For done or not_applicable give the verification date and evidence reference or justification. Never include secrets. This neither stops services nor returns assets. Re-read to check completion.`,
    annotations: toolAnnotations.write,
    input: { idempotency_key: z.uuid().lowercase(), record: employeeRecoveryInput },
    request: ({ record, idempotency_key }) => ({
      path: "/company/employee-lifecycle/offboarding",
      method: "POST",
      json: record,
      idempotencyKey: idempotency_key,
    }),
  })
  registerApiTool(server, {
    name: "list_accounts",
    description: "List System Accounts without Company profile data. Requires iam:read.",
    annotations: toolAnnotations.readOnly,
    input: {},
    request: () => ({ path: "/system/accounts" }),
  })
  registerApiTool(server, {
    name: "get_account",
    description: "Read one System Account without Company profile data. Requires iam:read.",
    annotations: toolAnnotations.readOnly,
    input: { account_id: accountId },
    request: ({ account_id }) => ({ path: `/system/accounts/${segment(account_id)}` }),
  })
  registerApiTool(server, {
    name: "create_account",
    description: `Create an opaque System Account without a Company person. Requires iam:write. ${intentNote} ${stepUpNote}`,
    annotations: toolAnnotations.write,
    input: { step_up_token: stepUpToken },
    request: ({ step_up_token }) => ({
      path: "/system/accounts",
      method: "POST",
      stepUpToken: step_up_token,
    }),
  })
  registerApiTool(server, {
    name: "update_account_status",
    description: `Activate, suspend or lock a System Account. Suspending the last root or yourself is rejected. Requires iam:write. ${intentNote} ${stepUpNote}`,
    annotations: toolAnnotations.destructive,
    input: {
      account_id: accountId,
      status: z.enum(["active", "suspended", "locked"]),
      step_up_token: stepUpToken,
    },
    request: ({ account_id, status, step_up_token }) => ({
      path: `/system/accounts/${segment(account_id)}`,
      method: "PATCH",
      json: { status },
      stepUpToken: step_up_token,
    }),
  })
  registerApiTool(server, {
    name: "list_account_identities",
    description: "List the sign-in identities bound to an Account. Requires iam:read.",
    annotations: toolAnnotations.readOnly,
    input: { account_id: accountId },
    request: ({ account_id }) => ({ path: `/system/accounts/${segment(account_id)}/identities` }),
  })
  registerApiTool(server, {
    name: "get_account_identity",
    description: "Read one sign-in identity bound to an Account. Requires iam:read.",
    annotations: toolAnnotations.readOnly,
    input: { account_id: accountId, identity_id: z.uuid().lowercase() },
    request: ({ account_id, identity_id }) => ({
      path: `/system/accounts/${segment(account_id)}/identities/${segment(identity_id)}`,
    }),
  })
  registerApiTool(server, {
    name: "create_account_identity",
    description: `Bind a passkey invitation or an external identity provider subject to an Account. Password identities are created by a person in the CLI, not here. Requires iam:write. ${intentNote} ${stepUpNote}`,
    annotations: toolAnnotations.write,
    input: {
      account_id: accountId,
      identity: z.discriminatedUnion("provider", [
        z.strictObject({ provider: z.literal("passkey"), email }),
        z.strictObject({
          provider: z.enum(["google", "github", "oidc"]),
          subject: z
            .string()
            .min(1)
            .max(255)
            .regex(/^[\x20-\x7e]+$/),
          email: z.string().trim().toLowerCase().email().max(254).nullable(),
          email_verified: z.boolean(),
        }),
      ]),
      step_up_token: stepUpToken,
    },
    request: ({ account_id, identity, step_up_token }) => ({
      path: `/system/accounts/${segment(account_id)}/identities`,
      method: "POST",
      json: identity,
      stepUpToken: step_up_token,
    }),
  })
  registerApiTool(server, {
    name: "delete_account_identity",
    description: `Remove a sign-in identity from an Account. The last active identity and the last root are protected. Requires iam:write. ${intentNote} ${stepUpNote}`,
    annotations: toolAnnotations.destructive,
    input: { account_id: accountId, identity_id: z.uuid().lowercase(), step_up_token: stepUpToken },
    request: ({ account_id, identity_id, step_up_token }) => ({
      path: `/system/accounts/${segment(account_id)}/identities/${segment(identity_id)}`,
      method: "DELETE",
      stepUpToken: step_up_token,
    }),
  })
  registerApiTool(server, {
    name: "create_passkey_enrollment",
    description: `Reissue a passkey enrollment invitation for an Account that lost its passkey. Requires iam:write. ${intentNote} ${stepUpNote}`,
    annotations: toolAnnotations.write,
    input: { account_id: accountId, step_up_token: stepUpToken },
    request: ({ account_id, step_up_token }) => ({
      path: `/system/accounts/${segment(account_id)}/passkey-enrollments`,
      method: "POST",
      stepUpToken: step_up_token,
    }),
  })
  registerApiTool(server, {
    name: "list_account_role_bindings",
    description:
      "List the System Role binding history of an Account, including roles that come from its departments and teams. group_id is the department or team a role comes from, and null for a role granted to the Account itself. Requires iam:read.",
    annotations: toolAnnotations.readOnly,
    input: { account_id: accountId },
    request: ({ account_id }) => ({
      path: `/system/accounts/${segment(account_id)}/role-bindings`,
    }),
  })
  registerApiTool(server, {
    name: "create_account_role_binding",
    description: `Grant a System Role to an Account, optionally scoped to one resource. Self-grants and permissions you do not hold are rejected. Requires iam:write. ${intentNote} ${stepUpNote}`,
    annotations: toolAnnotations.write,
    input: {
      account_id: accountId,
      role_id: z.string().min(1).max(255),
      resource: z
        .strictObject({ type: resourceType, id: z.string().min(1).max(255) })
        .nullable()
        .default(null),
      step_up_token: stepUpToken,
    },
    request: ({ account_id, role_id, resource, step_up_token }) => ({
      path: `/system/accounts/${segment(account_id)}/role-bindings`,
      method: "POST",
      json: { role_id, resource },
      stepUpToken: step_up_token,
    }),
  })
  registerApiTool(server, {
    name: "delete_account_role_binding",
    description: `Revoke a System Role binding from an Account. The last root is protected. Requires iam:write. ${intentNote} ${stepUpNote}`,
    annotations: toolAnnotations.destructive,
    input: { account_id: accountId, binding_id: z.uuid().lowercase(), step_up_token: stepUpToken },
    request: ({ account_id, binding_id, step_up_token }) => ({
      path: `/system/accounts/${segment(account_id)}/role-bindings/${segment(binding_id)}`,
      method: "DELETE",
      stepUpToken: step_up_token,
    }),
  })
  registerApiTool(server, {
    name: "list_account_directory",
    description: "List Accounts with their Company contact mapping. Requires iam:read.",
    annotations: toolAnnotations.readOnly,
    input: {
      status: z.enum(["active", "suspended", "locked"]).optional(),
      limit: numericText.optional(),
      offset: numericText.optional(),
    },
    request: (query) => ({ path: "/company/account-directory", query }),
  })
  registerApiTool(server, {
    name: "list_ledger_account_employee_links",
    description: "List links between System Accounts and Company employees in one organization.",
    annotations: toolAnnotations.readOnly,
    input: { organization_id: organizationId, ...companyListQuery },
    request: ({ organization_id, id, ...query }) => ({
      path: withIds("/company/account-employee-links", id),
      query,
      organizationId: organization_id,
    }),
  })
  registerApiTool(server, {
    name: "save_ledger_account_employee_links",
    description: `Create, revise or void links between System Accounts and Company employees. Each resource is a full account-employee-link revision. ${intentNote} Reuse idempotency_key when retrying.`,
    annotations: toolAnnotations.write,
    input: {
      organization_id: organizationId,
      expected_revision: expectedRevision,
      idempotency_key: idempotencyKey,
      reason: z.string().trim().min(1).max(2_000),
      resources: z
        .array(
          z.strictObject({
            organizationId: z.string().regex(/^\S{1,255}$/),
            type: z.literal("account-employee-link"),
            id: z.string().regex(/^\S{1,255}$/),
            revision: z.number().int().min(1),
            state: z.enum(["active", "void"]),
            effectiveFrom: z.iso.date(),
            effectiveTo: z.iso.date().nullable(),
            attributes: z.strictObject({
              accountId: z.string().regex(/^\S{1,255}$/),
              employeeId: z.string().regex(/^\S{1,255}$/),
            }),
          }),
        )
        .min(1)
        .max(100),
    },
    request: ({ organization_id, expected_revision, idempotency_key, ...body }) => ({
      path: "/company/account-employee-links",
      method: "POST",
      json: body,
      organizationId: organization_id,
      ifMatch: String(expected_revision),
      idempotencyKey: idempotency_key,
    }),
  })
}
