import { readOnly, destructive } from "@/mcp/lib/api-tool"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { apiRequest } from "@/mcp/lib/api-client"
import { contactCommandSchema } from "@/contexts/party/contact/domain/contact-command"
import { responseCommandSchema } from "@/contexts/talent/survey/domain/response-command"
import { surveyCommandSchema } from "@/contexts/talent/survey/domain/survey-command"
import { meetingCommandSchema } from "@/contexts/talent/meeting/domain/meeting-command"
import { developmentCommandSchema } from "@/contexts/talent/development/domain/development-command"
import { articleCommandSchema } from "@/contexts/knowledge/document/domain/article-command"
import { leaveCommandSchema } from "@/contexts/attendance/leave/domain/leave-command"
import { scheduleCommandSchema } from "@/contexts/attendance/schedule/domain/schedule-command"
import { shiftCommandSchema } from "@/contexts/attendance/shift/domain/shift-command"
import { assetCommandSchema } from "@/contexts/asset/equipment/domain/asset-command"
import { bookingCommandSchema } from "@/contexts/asset/booking/domain/booking-command"
import { recognitionCommandSchema } from "@/contexts/talent/recognition/domain/recognition-command"
import { orderCommandSchema } from "@/contexts/commerce/order/domain/order-command"
import { quotationCommandSchema } from "@/contexts/commerce/quotation/domain/quotation-command"
import { activityCommandSchema } from "@/contexts/commerce/activity/domain/activity-command"
import { opportunityCommandSchema } from "@/contexts/commerce/opportunity/domain/opportunity-command"
import { customerCommandSchema } from "@/contexts/party/counterparty/domain/customer-command"
import { offeringCommandSchema } from "@/contexts/catalog/offering/domain/offering-command"

export function registerCatalogTools(server: McpServer) {
  for (const [catalog, schema, description] of [
    [
      "contact",
      contactCommandSchema,
      "external contacts and their dated affiliations (search by name or email)",
    ],
    [
      "opportunity",
      opportunityCommandSchema,
      "leads and opportunities. Start at lead, qualify before negotiation. A lost deal may be reopened as qualified",
    ],
    [
      "activity",
      activityCommandSchema,
      "sales activities tied to an open lead or opportunity. Void a mistaken activity instead of deleting it",
    ],
    [
      "quotation",
      quotationCommandSchema,
      "sales quotations with versioned items. Start in draft. Submit the identical terms for review or withdraw them. This tool cannot approve a quote.",
    ],
    [
      "order",
      orderCommandSchema,
      "sales orders backed by an approved quotation and a customer confirmation reference. Confirm or cancel an order without modifying its accepted terms.",
    ],
    [
      "recognition",
      recognitionCommandSchema,
      "peer recognition points. Give up to 100 points per UTC month to other active employees. Only sender and recipient see messages. Sender may cancel.",
    ],
    [
      "booking",
      bookingCommandSchema,
      "facility reservations in UTC. Book a future interval for yourself or cancel your own reservation.",
    ],
    [
      "asset",
      assetCommandSchema,
      "equipment and facilities. Register available units, record stock checks, loans, returns and retirement.",
    ],
    [
      "shift",
      shiftCommandSchema,
      "your shifts with server clock punches, breaks and exact corrections. Close or correct using a separately approved request.",
    ],
    [
      "schedule",
      scheduleCommandSchema,
      "your planned shifts and overtime requests. Approval never replaces actual punches.",
    ],
    [
      "leave",
      leaveCommandSchema,
      "your leave notices, rescheduling, actual use and cancellation. No legal balance calculation.",
    ],
    [
      "article",
      articleCommandSchema,
      "company documents, minutes, decisions and sourced notes. Draft before publishing. Source permissions apply to derived notes. Verification concerns accuracy only.",
    ],
    [
      "development",
      developmentCommandSchema,
      "your skills, qualifications and training history. Evidence does not grant authority.",
    ],
    [
      "meeting",
      meetingCommandSchema,
      "one-on-one meetings. All notes are shared with the other participant.",
    ],
    [
      "survey",
      surveyCommandSchema,
      "named employee surveys. Only the author can change or close a survey.",
    ],
    [
      "response",
      responseCommandSchema,
      "named survey responses. The survey author can read submitted answers.",
    ],
    ["customer", customerCommandSchema, "trading parties (search by name or alias)"],
    ["offering", offeringCommandSchema, "products and services (search by name or code)"],
  ] as const) {
    const path = {
      customer: "/party/counterparties",
      contact: "/party/contacts",
      response: "/talent/responses",
      survey: "/talent/surveys",
      meeting: "/talent/meetings",
      development: "/talent/development",
      article: "/knowledge/documents",
      leave: "/attendance/leave",
      schedule: "/attendance/schedules",
      shift: "/attendance/shifts",
      asset: "/asset/equipment",
      booking: "/asset/bookings",
      recognition: "/talent/recognition",
      order: "/commerce/orders",
      quotation: "/commerce/quotations",
      activity: "/commerce/activities",
      opportunity: "/commerce/opportunities",
      offering: "/catalog/offerings",
    }[catalog]
    server.tool(
      `${catalog}_records`,
      `List ${description}. Set history with an ID to inspect revisions.`,
      {
        id: z.uuid().optional(),
        search: z.string().trim().min(1).max(200).optional(),
        history: z.boolean().optional(),
        ...(catalog === "article"
          ? {
              subject: z.string().trim().min(1).max(200).optional(),
              as_of: z.iso.date().optional(),
            }
          : {}),
        offset: z.number().int().min(0).optional(),
        limit: z.number().int().min(1).max(100).optional(),
      },
      readOnly,
      async (query) => ({
        content: [
          { type: "text" as const, text: JSON.stringify(await apiRequest(path, { query })) },
        ],
      }),
    )
    server.tool(
      `${catalog}_save`,
      `Create or revise ${description} only with explicit user intent. Expected revision 0 creates a record. Retry with the same body and key.`,
      {
        idempotency_key: z.uuid(),
        record: schema,
      },
      { ...destructive, idempotentHint: true },
      async ({ idempotency_key, record }) => ({
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(
              await apiRequest(path, {
                method: "POST",
                json: record,
                idempotencyKey: idempotency_key,
              }),
            ),
          },
        ],
      }),
    )
  }
}
