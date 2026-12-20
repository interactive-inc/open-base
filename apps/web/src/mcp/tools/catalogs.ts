import { readOnly, destructive, segment } from "@/mcp/lib/api-tool"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { apiRequest } from "@/mcp/lib/api-client"
import { responseCommandSchema } from "@open-base/core/talent/survey/domain/response-command"
import { surveyCommandSchema } from "@open-base/core/talent/survey/domain/survey-command"
import { meetingCommandSchema } from "@open-base/core/talent/meeting/domain/meeting-command"
import { developmentCommandSchema } from "@open-base/core/talent/development/domain/development-command"
import { articleCommandSchema } from "@open-base/core/knowledge/document/domain/article-command"
import { leaveCommandSchema } from "@open-base/core/attendance/leave/domain/leave-command"
import { scheduleCommandSchema } from "@open-base/core/attendance/schedule/domain/schedule-command"
import { shiftCommandSchema } from "@open-base/core/attendance/shift/domain/shift-command"
import { assetCommandSchema } from "@open-base/core/asset/equipment/domain/asset-command"
import { bookingCommandSchema } from "@open-base/core/asset/booking/domain/booking-command"
import { recognitionCommandSchema } from "@open-base/core/talent/recognition/domain/recognition-command"
import { orderCommandSchema } from "@open-base/core/commerce/order/domain/order-command"
import { contractCommandSchema } from "@open-base/core/commerce/contract/domain/contract-command"
import { purchaseCommandSchema } from "@open-base/core/commerce/purchase/domain/purchase-command"
import { quotationCommandSchema } from "@open-base/core/commerce/quotation/domain/quotation-command"
import { activityCommandSchema } from "@open-base/core/commerce/activity/domain/activity-command"
import { opportunityCommandSchema } from "@open-base/core/commerce/opportunity/domain/opportunity-command"
import { customerCommandSchema } from "@open-base/core/external/counterparty/domain/customer-command"
import { offeringCommandSchema } from "@open-base/core/catalog/offering/domain/offering-command"

/** 全ての版ごと消せる台帳と、消せる人と記録。 */
const deletable: Partial<Record<string, string>> = {
  recognition:
    "Delete a peer recognition you sent, including a cancelled one, with all its versions. Its points return to the month's allowance. Records of other people are not found.",
  development:
    "Delete one of your own skill, qualification or training records with all its versions, including a withdrawn one. Records of other people are not found.",
  booking:
    "Delete a facility reservation you made with all its versions, including a cancelled, started or past one. Records of other people are not found.",
  equipment:
    "Delete an equipment unit or facility with all its versions, including loan, return, repair and retirement history. A facility that any reservation still refers to is refused: delete those reservations first. Its tag can then be reused.",
  offering:
    "Delete a product or service with all its versions. One that any inventory item, quotation, order or client project still refers to, in any version, is refused.",
  meeting:
    "Delete a one-on-one meeting you created with all its versions, including a cancelled one. The other participant cannot delete it, and records of other people are not found.",
  survey:
    "Delete a survey you created with all its versions, including a closed or cancelled one. Every response to it is deleted with it. Records of other people are not found.",
  survey_response:
    "Delete your own survey response with all its versions, including a withdrawn one. Records of other people are not found.",
  document:
    "Delete a document you own with all its versions, including a withdrawn one. Decision records are never deleted, and a document that another document cites as a source is refused until the citing document drops it or is deleted.",
  opportunity:
    "Delete a lead or opportunity with all its versions, including a lost or cancelled one. One that any activity, quotation, order or sales target snapshot still refers to, in any version, is refused.",
  activity: "Delete a sales activity with all its versions, including a void one.",
  counterparty:
    "Delete a counterparty with all its versions. One that any opportunity, quotation, order, contract, purchase, invoice, payment, expense, journal entry, tax profile, client project, license, inquiry or extension field still refers to, in any version, is refused; set it inactive instead. Its subject can then be used by another counterparty.",
}

export function registerCatalogTools(server: McpServer) {
  for (const [catalog, schema, description] of [
    [
      "opportunity",
      opportunityCommandSchema,
      "leads and opportunities. Start at lead, qualify before negotiation. A lost deal may be reopened as qualified. amount_yen is the expected amount in whole yen that sales targets weight by stage, or null while unknown",
    ],
    [
      "activity",
      activityCommandSchema,
      "sales activities tied to an open lead or opportunity. Void an activity to keep it, or delete a mistaken one",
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
      "contract",
      contractCommandSchema,
      "contracts with counterparties. Each change is a new version: conclude once, then amend, renew, correct, terminate or void. Renewals are never created automatically. Attach originals you uploaded as unused attachments.",
    ],
    [
      "purchase",
      purchaseCommandSchema,
      "purchases and outsourcing orders with suppliers. Request first, then submit the listed approval_payload as an application request; this tool cannot approve. Order only with the approved application number, then record receipts, inspections, price negotiations, payment facts, amendments and corrections as new versions. Payment due dates within the legal limit; promissory notes are not accepted. This tool never pays.",
    ],
    [
      "recognition",
      recognitionCommandSchema,
      "peer recognition points. Give up to 100 points per UTC month to other active employees. Only sender and recipient see messages. Sender may cancel.",
    ],
    [
      "booking",
      bookingCommandSchema,
      "facility reservations in UTC. Book a future interval for yourself, then change, cancel or re-reserve your own reservation, even after it started. The reason is optional",
    ],
    [
      "equipment",
      assetCommandSchema,
      "equipment and facilities. Register available units, record stock checks, loans, returns and retirement. The reason is optional",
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
      "document",
      articleCommandSchema,
      "company documents, minutes, decisions and sourced notes. Draft before publishing. Source permissions apply to derived notes. Verification concerns accuracy only. The reason is optional except for decision records. A withdrawn document other than a decision record can be drafted again by its owner; a decision record stays a decision and its withdrawal is final.",
    ],
    [
      "development",
      developmentCommandSchema,
      "your skills, qualifications and training history. Evidence does not grant authority.",
    ],
    [
      "meeting",
      meetingCommandSchema,
      "one-on-one meetings. All notes are shared with the other participant. Only the creator can change it. The reason is optional.",
    ],
    [
      "survey",
      surveyCommandSchema,
      "named employee surveys. Only the author can change or close a survey. The reason is optional.",
    ],
    [
      "survey_response",
      responseCommandSchema,
      "named survey responses. The survey author can read submitted answers. The reason is optional.",
    ],
    [
      "counterparty",
      customerCommandSchema,
      "trading parties (search by name or alias). Each points at its subject, an external organization or person registered first, which never changes and belongs to one counterparty only",
    ],
    [
      "offering",
      offeringCommandSchema,
      "products and services (search by name or code). The reason is optional",
    ],
  ] as const) {
    const path = {
      counterparty: "/external/counterparties",
      survey_response: "/talent/responses",
      survey: "/talent/surveys",
      meeting: "/talent/meetings",
      development: "/talent/development",
      document: "/knowledge/documents",
      leave: "/attendance/leave",
      schedule: "/attendance/schedules",
      shift: "/attendance/shifts",
      equipment: "/asset/equipment",
      booking: "/asset/bookings",
      recognition: "/talent/recognition",
      order: "/commerce/orders",
      contract: "/commerce/contracts",
      purchase: "/commerce/purchases",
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
        ...(catalog === "document"
          ? {
              subject: z.string().trim().min(1).max(200).optional(),
              as_of: z.iso.date().optional(),
            }
          : {}),
        ...(catalog === "contract"
          ? {
              due_by: z.iso
                .date()
                .optional()
                .describe(
                  "Only active contracts whose renewal or end deadline is on or before this date",
                ),
            }
          : {}),
        ...(catalog === "purchase"
          ? {
              due_by: z.iso
                .date()
                .optional()
                .describe(
                  "Only unpaid orders whose payment due date or legal limit is on or before this date, including overdue ones",
                ),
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
    const deletion = deletable[catalog]
    if (deletion)
      server.tool(
        `${catalog}_delete`,
        `${deletion} Use only with explicit user intent. Pass the revision from a fresh read as expected_revision; after a 409 read again. A retry after success returns 404. The deletion is kept in the audit log.`,
        { id: z.uuid(), expected_revision: z.number().int().positive().max(2147483647) },
        destructive,
        async ({ id, expected_revision }) => ({
          content: [
            {
              type: "text" as const,
              text: JSON.stringify(
                await apiRequest(`${path}/${segment(id)}`, {
                  method: "DELETE",
                  query: { expected_revision },
                }),
              ),
            },
          ],
        }),
      )
  }
}
