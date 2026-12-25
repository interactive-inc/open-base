import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { IsCounterpartyReferencedByOpportunities } from "@open-base/core/commerce/opportunity/interface/queries/is-counterparty-referenced-by-opportunities"
import { IsCounterpartyReferencedByQuotations } from "@open-base/core/commerce/quotation/interface/queries/is-counterparty-referenced-by-quotations"
import { IsCounterpartyReferencedByOrders } from "@open-base/core/commerce/order/interface/queries/is-counterparty-referenced-by-orders"
import { IsCounterpartyReferencedByContracts } from "@open-base/core/commerce/contract/interface/queries/is-counterparty-referenced-by-contracts"
import { IsCounterpartyReferencedByPurchases } from "@open-base/core/commerce/purchase/interface/queries/is-counterparty-referenced-by-purchases"
import { IsCounterpartyReferencedByInvoices } from "@open-base/core/accounting/invoice/interface/queries/is-counterparty-referenced-by-invoices"
import { IsCounterpartyReferencedByExpenses } from "@open-base/core/accounting/expense/interface/queries/is-counterparty-referenced-by-expenses"
import { IsCounterpartyReferencedByJournals } from "@open-base/core/accounting/journal/interface/queries/is-counterparty-referenced-by-journals"
import { IsCounterpartyReferencedByTaxProfiles } from "@open-base/core/accounting/tax/interface/queries/is-counterparty-referenced-by-tax-profiles"
import { IsCounterpartyReferencedByProjects } from "@open-base/core/work/project/interface/queries/is-counterparty-referenced-by-projects"
import { IsCounterpartyReferencedByLicenses } from "@open-base/core/asset/license/interface/queries/is-counterparty-referenced-by-licenses"
import { IsCounterpartyReferencedByExtensions } from "@open-base/core/app/collection/interface/queries/is-counterparty-referenced-by-extensions"
import { IsExternalReferencedByInquiries } from "@open-base/core/support/inquiry/interface/queries/is-external-referenced-by-inquiries"
import { IsCounterpartyReferencedByBankAccounts } from "@open-base/core/external/bank-account/interface/queries/is-counterparty-referenced-by-bank-accounts"
import { IsCounterpartyReferencedByCreditLimits } from "@open-base/core/external/credit-limit/interface/queries/is-counterparty-referenced-by-credit-limits"
import { IsCounterpartyReferencedByBillingPlans } from "@open-base/core/accounting/billing/interface/queries/is-counterparty-referenced-by-billing-plans"
import { IsCounterpartyReferencedByRevenueSchedules } from "@open-base/core/accounting/revenue/interface/queries/is-counterparty-referenced-by-revenue-schedules"
import { IsCounterpartyReferencedByPaymentRequests } from "@open-base/core/accounting/payment-request/interface/queries/is-counterparty-referenced-by-payment-requests"
import { DeleteCustomer } from "@open-base/core/external/counterparty/application/delete-customer"
import { CustomerRepository } from "@open-base/core/external/counterparty/infrastructure/repositories/customer.repository"

const params = z.strictObject({ counterparty: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と顧客台帳の変更権限を検査し、読んだ最新の版で取引先を全ての版ごと消す。商談、見積、受注、契約、購買、請求書、入金、請求の予定、売上の計上、支払依頼、経費、仕訳、消費税の登録、案件、ライセンス、問い合わせ、口座、与信の限度額、追加の項目からの参照が残れば断り、版を削除と同じバッチで照合して、消したことを監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor("counterparty:write")
    const context = withRevisionAccess(c, actor)
    const customersRepository = new CustomerRepository(context)
    const deleteCustomer = new DeleteCustomer(context, { customersRepository })
    const { counterparty } = c.req.valid("param")
    const isReferenced =
      (await new IsCounterpartyReferencedByOpportunities(context).execute({
        counterpartyId: counterparty,
      })) ||
      (await new IsCounterpartyReferencedByQuotations(context).execute({
        counterpartyId: counterparty,
      })) ||
      (await new IsCounterpartyReferencedByOrders(context).execute({
        counterpartyId: counterparty,
      })) ||
      (await new IsCounterpartyReferencedByContracts(context).execute({
        counterpartyId: counterparty,
      })) ||
      (await new IsCounterpartyReferencedByPurchases(context).execute({
        counterpartyId: counterparty,
      })) ||
      (await new IsCounterpartyReferencedByInvoices(context).execute({
        counterpartyId: counterparty,
      })) ||
      (await new IsCounterpartyReferencedByExpenses(context).execute({
        counterpartyId: counterparty,
      })) ||
      (await new IsCounterpartyReferencedByJournals(context).execute({
        counterpartyId: counterparty,
      })) ||
      (await new IsCounterpartyReferencedByTaxProfiles(context).execute({
        counterpartyId: counterparty,
      })) ||
      (await new IsCounterpartyReferencedByProjects(context).execute({
        counterpartyId: counterparty,
      })) ||
      (await new IsCounterpartyReferencedByLicenses(context).execute({
        counterpartyId: counterparty,
      })) ||
      (await new IsCounterpartyReferencedByExtensions(context).execute({
        counterpartyId: counterparty,
      })) ||
      (await new IsExternalReferencedByInquiries(context).execute({
        type: "counterparty",
        id: counterparty,
      })) ||
      (await new IsCounterpartyReferencedByBankAccounts(context).execute({
        counterpartyId: counterparty,
      })) ||
      (await new IsCounterpartyReferencedByCreditLimits(context).execute({
        counterpartyId: counterparty,
      })) ||
      (await new IsCounterpartyReferencedByBillingPlans(context).execute({
        counterpartyId: counterparty,
      })) ||
      (await new IsCounterpartyReferencedByRevenueSchedules(context).execute({
        counterpartyId: counterparty,
      })) ||
      (await new IsCounterpartyReferencedByPaymentRequests(context).execute({
        counterpartyId: counterparty,
      }))
    const result = await deleteCustomer.execute({
      id: counterparty,
      ...c.req.valid("query"),
      isReferenced,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
