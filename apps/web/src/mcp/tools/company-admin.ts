import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { registerApiTool } from "@/mcp/lib/api-tool"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { idempotencyKey } from "@/mcp/lib/idempotency-key"
import { intentNote } from "@/mcp/lib/intent-note"
import { organizationProfileVersionSchema } from "@/api/http/company/organization-profile-version.schema"

/** 会社の基本情報と人事発令の読み取りを扱う。 */
export function registerCompanyAdminTools(server: McpServer) {
  registerApiTool(server, {
    name: "organization_profile_show",
    description:
      "Read the company name, representative, locale, time zone, fiscal year start, address and phone number with the version organization_profile_update must send back. The address and phone number are the ones to print as the sender of an invoice or quotation; null means not recorded. Requires company:read in exactly one organization.",
    annotations: toolAnnotations.readOnly,
    input: {},
    request: () => ({ path: "/company/organization-profile" }),
  })
  registerApiTool(server, {
    name: "organization_profile_update",
    description: `Update the company profile at the version read with organization_profile_show. Leaving out address or phone keeps the recorded value; null removes it. An address needs at least one of region, city and lines. Requires Company administration. ${intentNote} Reuse idempotency_key when retrying; after a conflict read again.`,
    annotations: toolAnnotations.write,
    input: {
      idempotency_key: idempotencyKey,
      name: z.string().trim().min(1).max(2000),
      representativeName: z.string().trim().min(1).max(2000),
      locale: z.string(),
      timeZone: z.string(),
      fiscalYearStartMonth: z.number().int().min(1).max(12),
      address: z
        .strictObject({
          country: z
            .string()
            .regex(/^[A-Z]{2}$/)
            .nullable(),
          postalCode: z.string().trim().min(1).max(20).nullable(),
          region: z.string().trim().min(1).nullable(),
          city: z.string().trim().min(1).nullable(),
          lines: z.array(z.string().trim().min(1)),
        })
        .nullable()
        .optional(),
      phone: z.string().trim().min(1).max(50).nullable().optional(),
      version: organizationProfileVersionSchema,
      reason: z.string().trim().min(1).max(2000),
    },
    request: ({ idempotency_key, ...body }) => ({
      path: "/company/organization-profile",
      method: "PUT",
      json: body,
      idempotencyKey: idempotency_key,
    }),
  })
  registerApiTool(server, {
    name: "personnel_action_events_list",
    description:
      "List personnel action events in append order. Continue with after_sequence. Requires employee:lifecycle:apply or employee:attributes:read.",
    annotations: toolAnnotations.readOnly,
    input: {
      after_sequence: z.number().int().nonnegative().optional(),
      limit: z.number().int().min(1).max(100).optional(),
      recorded_since: z.iso.datetime({ offset: true }).optional(),
    },
    request: (query) => ({ path: "/company/personnel-action-events", query }),
  })
  registerApiTool(server, {
    name: "personnel_action_requests_list",
    description:
      "List personnel action requests I may see as a workflow participant or Company administrator.",
    annotations: toolAnnotations.readOnly,
    input: {
      target_employee_code: z.string().trim().min(1).max(64).optional(),
      status: z.enum(["pending", "approved", "rejected", "withdrawn"]).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    request: (query) => ({ path: "/company/personnel-action-requests", query }),
  })
}
