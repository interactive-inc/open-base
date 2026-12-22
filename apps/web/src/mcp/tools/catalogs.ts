import { readOnly, destructive } from "@/mcp/lib/api-tool"
import { segment } from "@/mcp/lib/segment"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { apiRequest } from "@/mcp/lib/api-request"
import { ResponseChangeValue } from "@open-base/core/talent/survey/domain/values/response-change.value"
import { SurveyChangeValue } from "@open-base/core/talent/survey/domain/values/survey-change.value"
import { MeetingChangeValue } from "@open-base/core/talent/meeting/domain/values/meeting-change.value"
import { DevelopmentChangeValue } from "@open-base/core/talent/development/domain/values/development-change.value"
import { ArticleChangeValue } from "@open-base/core/knowledge/document/domain/values/article-change.value"
import { leaveInputSchema } from "@open-base/core/attendance/leave/interface/leave-input"
import { scheduleInputSchema } from "@open-base/core/attendance/schedule/interface/schedule-input"
import { shiftInputSchema } from "@open-base/core/attendance/shift/interface/shift-input"
import { assetInputSchema } from "@open-base/core/asset/equipment/interface/asset-input"
import { bookingInputSchema } from "@open-base/core/asset/booking/interface/booking-input"
import { RecognitionChangeValue } from "@open-base/core/talent/recognition/domain/values/recognition-change.value"
import { orderInputSchema } from "@open-base/core/commerce/order/interface/order-input"
import { contractInputSchema } from "@open-base/core/commerce/contract/interface/contract-input"
import { purchaseInputSchema } from "@open-base/core/commerce/purchase/interface/purchase-input"
import { quotationInputSchema } from "@open-base/core/commerce/quotation/interface/quotation-input"
import { activityFields } from "@open-base/core/commerce/activity/lib/activity-fields"
import { opportunityInputSchema } from "@open-base/core/commerce/opportunity/interface/opportunity-input"
import { CustomerChangeValue } from "@open-base/core/external/counterparty/domain/values/customer-change.value"
import { offeringInputSchema } from "@open-base/core/catalog/offering/interface/offering-input"

/** 全ての版ごと消せる台帳と、消せる人と記録。 */
const deletable: Partial<Record<string, string>> = {
  recognition:
    "Delete a peer recognition you sent, including a cancelled one, with all its versions. Its points return to the month's allowance. Records of other people are not found.",
  development:
    "Delete one of your own skill, qualification or training records with all its versions, including a withdrawn one. Records of other people are not found.",
  booking:
    "Delete a facility reservation, whoever made it, with all its versions, including a cancelled, started or past one.",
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
    "Delete a document you own with all its versions, including a withdrawn one. Decision records are never deleted, and a document that another document cites as a source is refused until the citing document drops it or is deleted. The deletion is kept in the audit log.",
  opportunity:
    "Delete a lead or opportunity with all its versions, including a lost or cancelled one. One that any activity, quotation, order or sales target snapshot still refers to, in any version, is refused.",
  activity: "Delete a sales activity with all its versions, including a void one.",
  counterparty:
    "Delete a counterparty with all its versions. One that any opportunity, quotation, order, contract, purchase, invoice, payment, expense, journal entry, tax profile, client project, license, inquiry or extension field still refers to, in any version, is refused; set it inactive instead. Its subject can then be used by another counterparty. The deletion is kept in the audit log.",
}

export function registerCatalogTools(server: McpServer) {
  for (const [catalog, schema, description] of [
    [
      "opportunity",
      opportunityInputSchema,
      "leads and opportunities. Start at lead, qualify before negotiation. A lost deal may be reopened as qualified. amount_yen is the expected amount in whole yen that sales targets weight by stage, or null while unknown",
    ],
    [
      "activity",
      z.strictObject(activityFields),
      "sales activities tied to an open lead or opportunity. Void an activity to keep it, or delete a mistaken one",
    ],
    [
      "quotation",
      quotationInputSchema,
      "sales quotations with versioned items. Start in draft. Submit the identical terms for review or withdraw them. This tool cannot approve a quote.",
    ],
    [
      "order",
      orderInputSchema,
      "sales orders backed by an approved quotation and a customer confirmation reference. Confirm or cancel an order without modifying its accepted terms.",
    ],
    [
      "contract",
      contractInputSchema,
      "contracts with counterparties. Each change is a new version: conclude once, then amend, renew, correct, terminate or void. Renewals are never created automatically. Attach originals you uploaded as unused attachments.",
    ],
    [
      "purchase",
      purchaseInputSchema,
      "purchases and outsourcing orders with suppliers. Request first, then submit the listed approval_payload as an application request; this tool cannot approve. Order only with the approved application number, then record receipts, inspections, price negotiations, payment facts, amendments and corrections as new versions. Payment due dates within the legal limit; promissory notes are not accepted. This tool never pays.",
    ],
    [
      "recognition",
      RecognitionChangeValue.schema,
      "peer recognition points. Give up to 100 points per UTC month to other active employees. Only sender and recipient see messages. Sender may cancel.",
    ],
    [
      "booking",
      bookingInputSchema,
      "facility reservations in UTC. Book a future interval for yourself, then change, cancel or re-reserve your own reservation, even after it started. The reason is optional",
    ],
    [
      "equipment",
      assetInputSchema,
      "equipment and facilities. Register available units, record stock checks, loans, returns and retirement. The reason is optional",
    ],
    [
      "shift",
      shiftInputSchema,
      "your shifts with server clock punches, breaks and exact corrections. Close or correct using a separately approved request.",
    ],
    [
      "schedule",
      scheduleInputSchema,
      "your planned shifts and overtime requests. Approval never replaces actual punches.",
    ],
    [
      "leave",
      leaveInputSchema,
      "your leave notices, rescheduling, actual use and cancellation. No legal balance calculation.",
    ],
    [
      "document",
      ArticleChangeValue.schema,
      "company documents, minutes, decisions and sourced notes. Draft before publishing. Source permissions apply to derived notes. Verification concerns accuracy only. The reason is optional except for decision records. A withdrawn document other than a decision record can be drafted again by its owner; a decision record stays a decision and its withdrawal is final.",
    ],
    [
      "development",
      DevelopmentChangeValue.schema,
      "your skills, qualifications and training history. Evidence does not grant authority.",
    ],
    [
      "meeting",
      MeetingChangeValue.schema,
      "one-on-one meetings. All notes are shared with the other participant. Only the creator can change it. The reason is optional.",
    ],
    [
      "survey",
      SurveyChangeValue.schema,
      "named employee surveys. Only the author can change or close a survey. The reason is optional.",
    ],
    [
      "survey_response",
      ResponseChangeValue.schema,
      "named survey responses. The survey author can read submitted answers. The reason is optional.",
    ],
    [
      "counterparty",
      CustomerChangeValue.schema,
      "trading parties (search by name or alias). Each points at its subject, an external organization or person registered first, which never changes and belongs to one counterparty only",
    ],
    [
      "offering",
      offeringInputSchema,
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
        `${deletion} Use only with explicit user intent. Pass the revision from a fresh read as expected_revision; after a 409 read again. A retry after success returns 404.`,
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
