import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { readCostAllocations } from "@/api/http/accounting/read-cost-allocations"
import { TaxCalculator } from "@open-base/core/tax/tax/interface/operations/tax-calculator"
import { readRequestSubmission } from "@/api/http/read-request-submission"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { isFeatureReadable } from "@/api/http/features/is-feature-readable"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { IsContractActive } from "@open-base/core/contract/contract/interface/queries/is-contract-active"
import { IsWithinSupplierContract } from "@open-base/core/contract/contract/interface/queries/is-within-supplier-contract"
import { FindInventoryItemFault } from "@open-base/core/inventory/inventory/interface/queries/find-inventory-item-fault"
import { IsPartyActive } from "@open-base/core/party/counterparty/interface/queries/is-party-active"
import { IsKnownPerson } from "@open-base/core/party/person/interface/queries/read-known-person"
import { IsCustomerVersionCurrent } from "@open-base/core/party/counterparty/interface/queries/is-customer-version-current"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { parsePurchaseApprovalWaiver } from "@/api/http/commerce/parse-purchase-approval-waiver"
import { readPurchaseJournal } from "@/api/http/commerce/read-purchase-journal"
import { purchaseInputSchema } from "@/api/http/commerce/purchase-input"
import { RecordPurchase } from "@open-base/core/procurement/purchase/application/record-purchase"
import { PurchaseRepository } from "@open-base/core/procurement/purchase/infrastructure/repositories/purchase.repository"

// @authorization permission - 在籍と購買台帳の参照権限を検査する
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator(
    "query",
    catalogQuerySchema
      .safeExtend({
        due_by: z.iso.date().optional(),
        pending_by: z.iso.date().optional(),
        inspection_by: z.iso.date().optional(),
      })
      .refine(
        (query) =>
          !query.history ||
          (query.due_by === undefined &&
            query.pending_by === undefined &&
            query.inspection_by === undefined),
      ),
  ),
  async (c) => {
    const actor = await c.var.requireEmployedActor("purchase:read")
    const context = withRevisionAccess(c, actor)
    const repository = new PurchaseRepository(context)
    const query = c.req.valid("query")
    const data = await repository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と購買台帳の変更権限を検査し、発注はSystemの承認か、承認を省くという導入先の決まりに合う契約、依頼と発注は取引先と契約の参照権限と今の状態を確かめ、宛先のある依頼、発注、訂正は社外の人物の参照権限も求める。明細が新しく指す案件と在庫の品目は、本人が読めるものに限る
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", purchaseInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("purchase:write", "purchase:read")
    const checksReferences = ["requested", "revised", "ordered"].includes(command.change.type)
    if (checksReferences) {
      requireReadableFeature(c, actor, {
        key: "counterparty",
        message: "counterparty_reference_forbidden",
      })
      if (command.contract !== null) {
        requireReadableFeature(c, actor, {
          key: "contract",
          message: "contract_reference_forbidden",
        })
      }
    }
    // 受領や支払いは、人物を読めない人も宛先を変えずに記録する。
    if (
      command.recipient_person_id !== undefined &&
      (checksReferences || command.change.type === "corrected")
    ) {
      requireReadableFeature(c, actor, { key: "person", message: "person_reference_forbidden" })
    }
    const today = c.var.businessDateOf(actor.now.toISOString())
    const context = withRevisionAccess(c, { ...actor, today })
    const repository = new PurchaseRepository(context)
    const recordPurchase = new RecordPurchase(context, {
      purchaseRepository: repository,
    })
    const allocates = ["requested", "revised", "amended", "corrected"].includes(command.change.type)
    const allocations = await readCostAllocations(c, context, actor, {
      lines: allocates ? command.lines : [],
      on: today,
    })
    const items = allocates
      ? command.lines.flatMap((line) =>
          line.item_id === undefined ? [] : [{ id: line.item_id, unit: line.unit }],
        )
      : []
    const categorized = allocates ? command.lines.flatMap((line) => line.tax_category ?? []) : []
    const posts = command.change.type === "inspected" || command.change.type === "paid"
    const journal = posts ? readPurchaseJournal(c) : null
    if (journal && command.lines.some((line) => line.tax_category !== undefined)) {
      requireReadableFeature(c, actor, { key: "tax", message: "tax_reference_forbidden" })
    }
    const result = await recordPurchase.execute({
      ...command,
      key: key.data,
      accountId: actor.accountId,
      procedure: c.env.PURCHASE_REQUEST_PROCEDURE,
      submission: await readRequestSubmission(c, {
        number: "application_number" in command.change ? command.change.application_number : null,
        procedure: c.env.PURCHASE_REQUEST_PROCEDURE,
      }),
      isApprovalWaivedUnderContract:
        parsePurchaseApprovalWaiver(c.env.PURCHASE_APPROVAL_WAIVED_UNDER_CONTRACT) &&
        (command.change.type === "ordered" || command.change.type === "amended") &&
        command.contract !== null &&
        isFeatureReadable(c, actor, "contract") &&
        (await new IsWithinSupplierContract(context).execute({
          contract: command.contract,
          currency: command.currency,
          amount_minor: command.total_minor,
        })),
      isSupplierActive:
        checksReferences &&
        (await new IsPartyActive(context).execute({
          id: command.counterparty_id,
          role: "supplier",
          date: today,
        })),
      isSupplierCurrent:
        checksReferences &&
        (await new IsCustomerVersionCurrent(context).execute({
          id: command.counterparty_id,
          revision: command.counterparty_revision,
          name: command.counterparty_name,
        })),
      isContractActive:
        checksReferences &&
        command.contract !== null &&
        (await new IsContractActive(context).execute({
          contract: command.contract,
          counterpartyId: command.counterparty_id,
          date: today,
        })),
      isRecipientKnown:
        command.recipient_person_id !== undefined &&
        (await new IsKnownPerson(context).execute({ id: command.recipient_person_id })),
      areProjectsKnown: allocations.areProjectsKnown,
      areOrganizationsActive: allocations.areOrganizationsActive,
      itemFault:
        items.length === 0
          ? null
          : isFeatureReadable(c, actor, "inventory")
            ? await new FindInventoryItemFault(context).execute({ items, on: today })
            : "unavailable",
      areTaxCategoriesKnown:
        categorized.length === 0 ||
        !(
          new TaxCalculator().invoice({
            currency: "JPY",
            price_basis: "inclusive",
            rounding: "floor",
            lines: categorized.map((category) => ({
              amount_minor: 1,
              category,
              taxed_on: today,
              date_basis: "delivery",
              transitional: null,
            })),
          }) instanceof ApplicationError
        ),
      journal,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
