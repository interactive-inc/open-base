import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { segment } from "@/mcp/lib/segment"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { apiRequest } from "@/mcp/lib/api-request"
import { jsonResult } from "@/mcp/lib/json-result"
import { surveyResponseInputSchema } from "@/api/http/talent/survey-response-input"
import { surveyInputSchema } from "@/api/http/talent/survey-input"
import { meetingInputSchema } from "@/api/http/talent/meeting-input"
import { developmentInputSchema } from "@/api/http/talent/development-input"
import { documentInputSchema } from "@/api/http/knowledge/document-input"
import { registerLeaveGrantTools } from "@/mcp/tools/leave-grant"
import { leaveInputSchema } from "@/api/http/attendance/leave-input"
import { scheduleInputSchema } from "@/api/http/attendance/schedule-input"
import { shiftInputSchema } from "@/api/http/attendance/shift-input"
import { assetInputSchema } from "@/api/http/asset/asset-input"
import { bookingInputSchema } from "@/api/http/asset/booking-input"
import { recognitionInputSchema } from "@/api/http/talent/recognition-input"
import { orderInputSchema } from "@/api/http/commerce/order-input"
import { contractInputSchema } from "@/api/http/commerce/contract-input"
import { purchaseInputSchema } from "@/api/http/commerce/purchase-input"
import { quotationInputSchema } from "@/api/http/commerce/quotation-input"
import { opportunityInputSchema } from "@/api/http/commerce/opportunity-input"
import { counterpartyInputSchema } from "@/api/http/external/counterparty-input"
import { offeringInputSchema } from "@/api/http/catalog/offering-input"
import { priceListInputSchema } from "@/api/http/catalog/price-list-input"

/** 台帳ごとに公開名、必要な機能、送信先を一緒に定義する。削除の案内は削除できる台帳だけが持つ。 */
const catalogs = [
  {
    catalog: "opportunity",
    feature: "opportunity",
    path: "/commerce/opportunities",
    schema: opportunityInputSchema,
    list: "list_opportunities",
    save: "save_opportunity",
    description:
      "sales opportunities. For an open opportunity, partial_won_yen counts the already won part of amount_yen. Omit to keep it, clear with null before closing. Find opportunities (search by name, or by the ID of the customer or of a stakeholder), from the first sign of interest to a won or lost deal. Someone you have not confirmed yet belongs in save_lead. stage_id is one of the company's own stages from list_opportunity_stages; a deal may start in any active stage and move forward, skip, move back, be won, be lost or be reopened by changing it. close_on is the expected closing date while open and the actual date once won or lost. A won stage needs a customer and close_on. loss_reason is optional and only for a lost stage. A customer cannot be replaced once set. amount_yen is the amount in whole yen, or null while unknown: sales targets weight it by the stage probability while the deal is open and count all of it once won, so correct it when the won amount differs. owner_employee_id and organization_unit_id are the employee and department of your company in charge; a new one must be active today. stakeholders are the external people involved in the deal, the main contact first, each registered beforehand and listed once with an optional role. Always send all three: null, null and an empty list when there are none. lead_id and campaign_id say which lead the deal came from and which campaign brought it: leave them out to keep the current ones, or send null to clear them. opened_on is the day the deal started, never after today, and description is free text about it: omit either to keep it, or send null to clear it. status cancelled takes out a deal recorded by mistake without losing its versions: it leaves the default list, the forecast, the target results and the campaign counts, and no new quotation, activity, inquiry or signature may point at it. Omit status to keep it, and send active to bring the deal back. A deal that was really lost belongs in a lost stage instead",
    deletion: {
      name: "delete_opportunity",
      description:
        "Delete an opportunity with all its versions, including a won, lost or cancelled one. One that any activity, quotation, order or sales target snapshot still refers to, in any version, that the latest version of an inquiry points at, or that has a file on it, is refused; set its status to cancelled instead.",
    },
  },
  {
    catalog: "quotation",
    feature: "quotation",
    path: "/commerce/quotations",
    schema: quotationInputSchema,
    list: "list_quotations",
    save: "save_quotation",
    description:
      "sales quotations with versioned items. Keep the actual agreement, notice and effective dates, applicable return terms and supporting references in terms before submitting; activity notes can be deleted. Find sent terms with status submitted, issued_from and issued_to, customer_name and a currency for amount bounds. Use id and history to include older submitted versions. Start in draft. Submit the identical terms for review or withdraw them. This tool cannot approve a quote. Leave out an optional term that does not apply. number is the number your company gives the quotation: no two quotations share one, a later draft may add it, and it never changes once set. recipient_person_id is the external person the quotation is addressed to. A line may name the plan_id of its offering and copy the price in force today as list_unit_minor, so that a reviewer can compare it with the offered unit_minor; it is refused when it differs. price_list_id says which of the price lists those prices come from; without it they are the standard prices. discount_reason tells the reviewer why the price was lowered. issued_on is the date written on the quotation, never after valid_through; it may be in the future. term_months is the length in months of the contract being quoted. Both are part of the terms sent for review.",
  },
  {
    catalog: "order",
    feature: "order",
    path: "/commerce/orders",
    schema: orderInputSchema,
    list: "list_orders",
    save: "save_order",
    description:
      "sales orders backed by an approved quotation and a customer confirmation reference. Confirm or cancel an order without modifying its accepted terms. Use list_contracts to find the customer contract and pass its current id and revision as contract. If order_contract_limit is returned, use list_orders with contract_id to review confirmed orders on that contract, then retry after cancellations or an agreed amendment. application_number is the approved application of the quotation. Send null only when your company takes orders at list price without an approval: no line may be discounted or offered below its list_unit_minor, and every line must carry one; otherwise it is refused.",
  },
  {
    catalog: "contract",
    feature: "contract",
    path: "/commerce/contracts",
    schema: contractInputSchema,
    list: "list_contracts",
    save: "save_contract",
    description:
      "contracts with counterparties. For a fixed customer contract set pricing.limit_orders=true to cap cumulative orders linked to it at amount_minor across versions, excluding cancellations. Omit to keep the existing setting on fixed pricing. Each change is a new version: draft it while it is still being agreed, conclude once, then amend, renew, correct, terminate or void. Drafting is optional; a contract already signed starts concluded. A draft has concluded_on null, may be redrafted freely except for the counterparty, and is refused by purchases, invoices and licenses. Concluding needs concluded_on. If approval is configured, request prepare_approval=true to preview approval_payload without saving. Submit its exact fields for review, then send the same contract with application_number and omit prepare_approval. terms may be null in any version when an attached original has the wording; a version with neither is refused. Renewals are never created automatically. owner_employee_id is the employee in charge, to be told when a renewal or end decision is near; always send it, null when nobody is, and any version may change it. A new one must be active today. counterparty_person_id is the external person in charge on the other side: omit it to keep the current one, or send null to clear it. Attach originals you uploaded as unused attachments: every version keeps the earlier ones and appends new ones. A correction may change only one of the two people in charge, or only append originals. get_record_attachment_url gives the URL that saves an original.",
  },
  {
    catalog: "purchase",
    feature: "purchase",
    path: "/commerce/purchases",
    schema: purchaseInputSchema,
    list: "list_purchases",
    save: "save_purchase",
    description:
      "purchases and outsourcing orders with suppliers. Request first, then submit the listed approval_payload as an application request; this tool cannot approve. Order only with the approved application number, or with null when your company takes orders under a contract without an approval and the cumulative total of all uncancelled orders stays within the agreed amount for the active supplier contract (all dates for a fixed price, or the contract cycle containing ordered_on for a recurring price); otherwise null is refused. For split deliveries set receipts[].quantities in order line order. Inspect each delivery before recording the next. Then record receipts, inspections, price negotiations, payment facts, amendments and corrections as new versions. For split payments, append one dated item to payment.parts on each paid change. Set payment.amount_minor to the cumulative amount, and paid_on and method to the latest item. The purchase stays due until the full total is recorded. Payment due dates within the legal limit; promissory notes are not accepted. recipient_person_id is the external person the order is addressed to: leave it out when there is none, send the same one in every later version, and change it only while revising the request or correcting a record. A line may name the project_id and organization_id that bear the cost, the inventory item_id and a tax_category; after ordering, corrected can still move the project, the department and the tax category. When journal integration is configured, acceptance and payment each create a draft journal entry that still needs approval. This tool never pays.",
  },
  {
    catalog: "recognition",
    feature: "recognition",
    path: "/talent/recognition",
    schema: recognitionInputSchema,
    list: "list_peer_recognitions",
    save: "save_peer_recognition",
    description:
      "peer recognition points. Give up to 100 points per UTC month to other active employees. The list includes your current allowance, used and remaining points. The month turns at 00:00 UTC. Cancellation restores only the original month. Only sender and recipient see messages. Sender may cancel.",
    deletion: {
      name: "delete_peer_recognition",
      description:
        "Delete a peer recognition you sent, including a cancelled one, with all its versions. Its points return to the month's allowance. Records of other people are not found.",
    },
  },
  {
    catalog: "booking",
    feature: "booking",
    path: "/asset/bookings",
    schema: bookingInputSchema,
    list: "list_facility_bookings",
    save: "save_facility_booking",
    description:
      "facility reservations in UTC. Book a future interval for yourself, then change, cancel or re-reserve your own reservation, even after it started. The reason is optional",
    deletion: {
      name: "delete_facility_booking",
      description:
        "Delete a facility reservation, whoever made it, with all its versions, including a cancelled, started or past one.",
    },
  },
  {
    catalog: "equipment",
    feature: "equipment",
    path: "/asset/equipment",
    schema: assetInputSchema,
    list: "list_equipment",
    save: "save_equipment",
    description:
      "equipment and facilities. Register available units, record stock checks, loans, returns and retirement. location is null when the place is not fixed or not known. A loan names the borrower in holder_id and the day to return it in due_on, today or later, or null when nobody set a day, as for a computer used for as long as the person works here. For a stock check use action inspect and send inspection: on is the day the unit was checked (never after today), result is present, damaged, or missing when it was not there, and note is a note or null. Omit inspection for every other action. inspection shows the latest inspection by date. An older check stays in recorded_inspection on that revision. Missing equipment cannot be lent until checked again. The reason is optional",
    deletion: {
      name: "delete_equipment",
      description:
        "Delete an equipment unit or facility with all its versions, including loan, return, repair and retirement history. A facility that any reservation still refers to, or a unit or facility that has a file on it, is refused: delete those reservations and unlink those files first. Its tag can then be reused.",
    },
  },
  {
    catalog: "shift",
    feature: "shift",
    path: "/attendance/shifts",
    schema: shiftInputSchema,
    list: "list_shifts",
    save: "save_shift",
    description:
      "your shifts with server clock punches, breaks and exact corrections. Punch in on a new business date with a new ID even if an earlier shift still lacks a clock-out. The new punches are held out of totals until the overlap is resolved. Close or correct using a separately approved request.",
  },
  {
    catalog: "schedule",
    feature: "schedule",
    path: "/attendance/schedules",
    schema: scheduleInputSchema,
    list: "list_work_schedules",
    save: "save_work_schedule",
    description:
      "your planned shifts and overtime requests. To move or cancel a started or previously corrected plan, or move one into the past, use list_work_schedules for the current revision. Set preview_correction=true with the proposed times and reason. No version is saved. Submit the returned approval_payload via submit_application. After independent approval, omit preview_correction and repeat the same change with application_number and a fresh key. Approval never replaces actual punches.",
  },
  {
    catalog: "leave",
    feature: "leave",
    path: "/attendance/leave",
    schema: leaveInputSchema,
    list: "list_leave_records",
    save: "save_leave_record",
    description:
      "your leave notices, rescheduling, actual use and cancellation. For take or correct, deduction can identify one leave grant and its latest revision, unit and amount. Repeat it on a correction. Cancellation releases the amount. For reconciliation set register=true. Search by category or status. Providing employee_id returns a register without reasons or references and requires organization and leave management for another employee. Only these managers can set retired_employee_id on an existing notice after retirement for take, correct or cancel with a reason and reference.",
  },
  {
    catalog: "document",
    feature: "document",
    path: "/knowledge/documents",
    schema: documentInputSchema,
    list: "list_company_documents",
    save: "save_company_document",
    description:
      "company documents, minutes, decisions and sourced notes. Draft before publishing. Filter by verification or source_id. Source permissions apply to derived notes. Verification concerns accuracy only. The reason is optional except for decision records. A withdrawn document other than a decision record can be drafted again by its owner; a decision record stays a decision and its withdrawal is final.",
    deletion: {
      name: "delete_company_document",
      description:
        "Delete a document you own with all its versions, including a withdrawn one. Decision records are never deleted, and a document that another document cites as a source is refused until the citing document drops it or is deleted. The deletion is kept in the audit log.",
    },
  },
  {
    catalog: "development",
    feature: "development",
    path: "/talent/development",
    schema: developmentInputSchema,
    list: "list_skill_development_records",
    save: "save_skill_development_record",
    description:
      "your skills, qualifications and training history. Evidence does not grant authority.",
    deletion: {
      name: "delete_skill_development_record",
      description:
        "Delete one of your own skill, qualification or training records with all its versions, including a withdrawn one. Records of other people are not found.",
    },
  },
  {
    catalog: "meeting",
    feature: "meeting",
    path: "/talent/meetings",
    schema: meetingInputSchema,
    list: "list_one_on_one_meetings",
    save: "save_one_on_one_meeting",
    description:
      "one-on-one meetings. All notes are shared with the other participant. Only the creator can change it. The reason is optional.",
    deletion: {
      name: "delete_one_on_one_meeting",
      description:
        "Delete a one-on-one meeting you created with all its versions, including a cancelled one. The other participant cannot delete it, and records of other people are not found.",
    },
  },
  {
    catalog: "survey",
    feature: "survey",
    path: "/talent/surveys",
    schema: surveyInputSchema,
    list: "list_surveys",
    save: "save_survey",
    description:
      "named employee surveys. Only the author can change or close a survey. The reason is optional.",
    deletion: {
      name: "delete_survey",
      description:
        "Delete a survey you created with all its versions, including a closed or cancelled one. Every response to it is deleted with it. Records of other people are not found.",
    },
  },
  {
    catalog: "survey_response",
    feature: "survey",
    path: "/talent/responses",
    schema: surveyResponseInputSchema,
    list: "list_survey_responses",
    save: "save_survey_response",
    description:
      "named survey responses. The survey author can read submitted answers. The reason is optional.",
    deletion: {
      name: "delete_survey_response",
      description:
        "Delete your own survey response with all its versions, including a withdrawn one. Records of other people are not found.",
    },
  },
  {
    catalog: "counterparty",
    feature: "counterparty",
    path: "/external/counterparties",
    schema: counterpartyInputSchema,
    list: "list_counterparties",
    save: "save_counterparty",
    description:
      "trading parties (search by name or alias). Each points at its subject, an external organization or person registered first, which never changes and belongs to one counterparty only. owner_employee_id is the active employee of your company to tell when the party gets in touch: omit it to keep the previous owner, or send null to clear it. code is the number your company gives the party, unique among the latest versions, inactive parties included: omit it to keep it, or send null to give it up",
    deletion: {
      name: "delete_counterparty",
      description:
        "Delete a counterparty with all its versions. One that any opportunity, quotation, order, contract, purchase, invoice, payment, billing plan, revenue schedule, payment request, expense, journal entry, tax profile, client project, license, inquiry, bank account, credit limit or extension field still refers to, in any version, is refused; set it inactive instead. Its subject can then be used by another counterparty. The deletion is kept in the audit log.",
    },
  },
  {
    catalog: "offering",
    feature: "offering",
    path: "/catalog/offerings",
    schema: offeringInputSchema,
    list: "list_products",
    save: "save_products",
    description:
      "products and services (search by name or code). A plan has prices by currency and period: one with the price_list_id of a registered price list applies to that list, and one without it is the standard price. The reason is optional",
    deletion: {
      name: "delete_product",
      description:
        "Delete a product or service with all its versions. One that any inventory item, quotation, order or client project still refers to, in any version, is refused.",
    },
  },
  {
    catalog: "price_list",
    feature: "offering",
    path: "/catalog/price-lists",
    schema: priceListInputSchema,
    list: "list_price_lists",
    save: "save_price_lists",
    description:
      "price lists (search by name), one for each region or sales channel with its own prices. A list has only a name and a status; the amounts are the prices of offerings that point at it. An inactive list cannot be used in a new quotation, while quotations already submitted can still be ordered. The reason is optional",
    deletion: {
      name: "delete_price_list",
      description:
        "Delete a price list with all its versions. One that a price of any offering or any quotation still refers to, in any version, is refused; set it inactive instead.",
    },
  },
] as const

/** 版で持つ台帳の道具を、設定で止めた機能の分を除いて登録する。 */
export function registerCatalogTools(server: McpServer, disabledFeatures: ReadonlySet<string>) {
  if (!disabledFeatures.has("leave")) {
    registerLeaveGrantTools(server)
  }
  for (const entry of catalogs) {
    if (disabledFeatures.has(entry.feature)) {
      continue
    }
    const { catalog, path, schema, description } = entry
    server.tool(
      entry.list,
      `List ${description}. Set history with an ID to inspect revisions.`,
      {
        id: z.uuid().lowercase().optional(),
        search: z.string().trim().min(1).max(200).optional(),
        history: z.boolean().optional(),
        ...(catalog === "leave"
          ? {
              register: z.boolean().optional(),
              employee_id: z
                .string()
                .regex(/^\S{1,128}$/)
                .optional(),
            }
          : {}),
        ...(catalog === "counterparty" || catalog === "offering"
          ? { ids: z.array(z.uuid().lowercase()).min(1).optional() }
          : {}),
        ...(catalog === "document"
          ? {
              subject: z.string().trim().min(1).max(200).optional(),
              verification: z.enum(["verified", "disputed", "unchecked"]).optional(),
              source_id: z.uuid().lowercase().optional(),
              as_of: z.iso.date().optional(),
            }
          : {}),
        ...(catalog === "order" ? { contract_id: z.uuid().lowercase().optional() } : {}),
        ...(catalog === "quotation"
          ? {
              customer_id: z.uuid().lowercase().optional(),
              customer_name: z.string().trim().min(1).max(200).optional(),
              issued_from: z.iso.date().optional(),
              issued_to: z.iso.date().optional(),
              currency: z
                .string()
                .regex(/^[A-Z]{3}$/)
                .optional(),
              min_amount_minor: z.number().int().nonnegative().optional(),
              max_amount_minor: z.number().int().nonnegative().optional(),
              status: z.enum(["submitted", "withdrawn", "draft"]).optional(),
              opportunity_id: z
                .uuid()
                .lowercase()
                .optional()
                .describe("Only quotations for this opportunity"),
              number: z
                .string()
                .trim()
                .min(1)
                .max(200)
                .optional()
                .describe("Only the quotation with exactly this number"),
            }
          : {}),
        ...(catalog === "contract"
          ? {
              status: z.enum(["draft", "active", "terminated", "voided"]).optional(),
              owner_employee_id: z
                .string()
                .regex(/^\S{1,128}$/)
                .optional()
                .describe("Only contracts this employee is in charge of"),
              concluded_from: z.iso.date().optional(),
              concluded_to: z.iso.date().optional(),
              currency: z
                .string()
                .regex(/^[A-Z]{3}$/)
                .optional(),
              min_amount_minor: z.number().int().nonnegative().optional(),
              max_amount_minor: z.number().int().nonnegative().optional(),
              due_from: z.iso
                .date()
                .optional()
                .describe(
                  "Only active contracts whose renewal or end deadline is on or after this date. Send today to leave out the ones already past it",
                ),
              due_by: z.iso
                .date()
                .optional()
                .describe(
                  "Only active contracts whose renewal or end deadline is on or before this date",
                ),
            }
          : {}),
        ...(catalog === "counterparty"
          ? {
              owner_employee_id: z
                .string()
                .regex(/^\S{1,128}$/)
                .optional()
                .describe("Only counterparties this employee is in charge of"),
              code: z
                .string()
                .trim()
                .min(1)
                .optional()
                .describe("Only the counterparty with exactly this company-assigned number"),
            }
          : {}),
        ...(catalog === "equipment"
          ? {
              not_inspected_since: z.iso
                .date()
                .optional()
                .describe(
                  "List non-retired units not checked since this date, including units never checked",
                ),
              inspection_result: z
                .enum(["present", "damaged", "missing"])
                .optional()
                .describe(
                  "Only units whose last stock check had this result, leaving out retired ones",
                ),
            }
          : {}),
        ...(catalog === "opportunity"
          ? {
              from: z.iso.date().optional(),
              to: z.iso.date().optional(),
              reconcile: z
                .literal("orders")
                .optional()
                .describe(
                  "With order:read and history off, compare amount_yen with confirmed orders. order_review.difference_yen is the forecast minus ordered yen. Review cancelled orders, partial wins and foreign currency separately.",
                ),
              stage_id: z
                .uuid()
                .lowercase()
                .optional()
                .describe("Only opportunities now in this stage"),
              owner_employee_id: z
                .string()
                .regex(/^\S{1,128}$/)
                .optional()
                .describe("Only opportunities this employee is in charge of"),
              organization_unit_id: z
                .string()
                .regex(/^\S{1,128}$/)
                .optional()
                .describe("Only opportunities this department is in charge of"),
              lead_id: z
                .uuid()
                .lowercase()
                .optional()
                .describe("Only opportunities that came from this lead"),
              campaign_id: z
                .uuid()
                .lowercase()
                .optional()
                .describe(
                  "Only opportunities that this campaign, or a campaign under it at any depth, brought",
                ),
              status: z
                .enum(["active", "cancelled"])
                .optional()
                .describe(
                  "Send cancelled for only the cancelled ones. Left out, they are listed only when you ask for one by ID",
                ),
            }
          : {}),
        ...(catalog === "purchase"
          ? {
              pending_by: z.iso
                .date()
                .optional()
                .describe("Orders with unresolved notice items scheduled on or before this date"),
              inspection_by: z.iso
                .date()
                .optional()
                .describe("Pending inspections with deadlines on or before this date"),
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
      toolAnnotations.readOnly,
      async ({ ids, ...query }) => {
        const search = new URLSearchParams(ids?.map((id) => ["ids", id]))
        return jsonResult(await apiRequest(`${path}?${search.toString()}`, { query }))
      },
    )
    server.tool(
      entry.save,
      `Create or revise ${description} only with explicit user intent. Expected revision 0 creates a record. Retry with the same body and key.`,
      {
        idempotency_key: z.uuid().lowercase(),
        record: schema,
      },
      { ...toolAnnotations.destructive, idempotentHint: true },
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
    if ("deletion" in entry) {
      server.tool(
        entry.deletion.name,
        `${entry.deletion.description} Use only with explicit user intent. Pass the revision from a fresh read as expected_revision; after a 409 read again. A retry after success returns 404.`,
        {
          id: z.uuid().lowercase(),
          expected_revision: z.number().int().positive().max(2147483647),
        },
        toolAnnotations.destructive,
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
}
