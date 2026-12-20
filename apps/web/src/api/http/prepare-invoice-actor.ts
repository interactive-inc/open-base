import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { prepareEmployedActor } from "@/api/http/prepare-employed-actor"
import { prepareInvoiceJournal } from "@/api/http/prepare-invoice-journal"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import { verifyApprovedSubmission } from "@open-base/core/system/workflow/interface/operations/verify-approved-submission"
import { requestControls } from "@/lib/http/request-controls"
import type { InvoiceCommand } from "@open-base/core/accounting/invoice/domain/invoice-command"
import type { InvoiceEntity } from "@open-base/core/accounting/invoice/domain/entities/invoice.entity"
import type { InvoicePaymentEntity } from "@open-base/core/accounting/invoice/domain/entities/invoice-payment.entity"
import type { InvoiceDrafting } from "@open-base/core/accounting/invoice/application/save-invoice"
import { openTaxCalculator } from "@open-base/core/accounting/tax/interface/operations/open-tax-calculator"
import { openTaxRegistrations } from "@open-base/core/accounting/tax/interface/operations/open-tax-registrations"
import { requireTaxProfileVersion } from "@open-base/core/accounting/tax/interface/queries/require-tax-profile-version"
import { readOrderAgreement } from "@open-base/core/commerce/order/interface/queries/read-order-agreement"
import { requireActiveContract } from "@open-base/core/commerce/contract/interface/queries/require-active-contract"
import { requireActiveParty } from "@open-base/core/external/counterparty/interface/queries/require-active-party"
import { requireCustomerVersion } from "@open-base/core/external/counterparty/interface/queries/require-customer-version"
import { readCounterpartySubject } from "@open-base/core/external/counterparty/interface/queries/read-counterparty-subject"
import {
  isSubjectContact,
  requireSubjectContact,
} from "@open-base/core/external/contact/interface/queries/read-subject-contact"

export type InvoicePermission = "invoice:read" | "invoice:write" | "invoice:payment"

/**
 * 請求と入金の主体。在籍と請求の権限をSystemとCompanyで確かめる。交付と取消はSystemの申請と判断で、
 * 本人以外の承認を確かめる。発行者と税額は消費税の公開操作で、取引先、受注、契約は各所有者の公開操作で
 * 求め、どれも版の追記と同じバッチで照合する。送る相手の連絡先は、取引先の主体を取引先の公開操作で読み、連絡先の
 * 公開操作で主体のものかを同じバッチで照合する。仕訳の下書きは仕訳の公開操作で同じバッチに並べる。
 */
export async function prepareInvoiceActor(c: Context<HonoEnv>, permission: InvoicePermission) {
  const actor = await prepareEmployedActor(c, permission)
  if (!actor.permissionKeys.has("invoice:read"))
    throw new HTTPException(403, { message: "permission_required" })
  const disabled = resolveDisabledFeatureKeys({
    enabledOptInApps: c.env.ENABLED_OPT_IN_APPS,
    disabledDefaultApps: c.env.DISABLED_DEFAULT_APPS,
  })
  const requires = (feature: string, key: string) => {
    if (disabled.includes(feature) || !actor.permissionKeys.has(key))
      throw new HTTPException(403, { message: `${feature}_reference_forbidden` })
  }
  const procedure = c.env.INVOICE_APPROVAL_PROCEDURE

  /** 申請番号の承認を、申請した人と、承認する版の前の版を記録した時刻で確かめる。 */
  const authorize = async (number: number, author: string, submittedAt: string) => {
    const result = await verifyApprovedSubmission(
      { env: { DB: actor.db } },
      { procedure, number, author, submittedAt, accountId: actor.accountId, at: actor.now },
    )
    if (result === "approval_unavailable")
      throw new HTTPException(503, { message: "invoice_approval_unavailable" })
    if (result === "approval_invalid")
      throw new HTTPException(409, { message: "invoice_approval_invalid" })
    requestControls.mark(c, "approval")
    return result
  }

  /**
   * 交付の日に効力のある自社の登録番号と、自社の端数処理で、一枚の請求書の税額を税率ごとに一回だけ
   * 端数処理して計算する。読んだ登録情報の版が保存の時まで変わらないことを確かめる。
   */
  const draft = async (invoice: InvoiceCommand): Promise<InvoiceDrafting> => {
    requires("tax", "tax:read")
    const issuer = await openTaxRegistrations(actor).issuerOn(invoice.issued_on)
    if (!issuer?.registration_number) return "invoice_issuer_unregistered"
    if (issuer.invoice_rounding === null) return "invoice_tax_rounding_unset"
    const tax = openTaxCalculator().invoice({
      currency: "JPY",
      price_basis: invoice.price_basis,
      rounding: issuer.invoice_rounding,
      lines: invoice.lines.map((line) => ({ amount_minor: line.amount_minor, ...line.tax })),
    })
    if (typeof tax === "string") return "invoice_tax_invalid"
    return {
      issuer: {
        name: issuer.name,
        registration_number: issuer.registration_number,
        profile: issuer.profile,
      },
      tax,
      guards: [requireTaxProfileVersion(actor.db, issuer.profile)],
    }
  }

  /** 確定して取り消していない受注の合意した条件。 */
  const order = async (id: string) => {
    requires("order", "order:read")
    return readOrderAgreement(actor.db, id)
  }

  /**
   * 下書き、訂正、交付の版で、受け手の取引先が利用中の顧客で、版と名称が最新のままかを確かめる。
   * 契約から作る請求書は、請求する期間の初日と末日に契約が有効かを確かめる。交付の版では、下書きで
   * 読んだ発行者の登録情報の版が変わっていないかも確かめる。送る相手の連絡先を指すときは、取引先の主体の連絡先で、
   * 指す版が最新で、取り消されておらず、交付の日に有効かを確かめる。
   */
  const references = async (invoice: InvoiceEntity) => {
    if (!invoice.checksReferences) return []
    const { counterparty, contact, basis, issued_on, issuer, status } = invoice.snapshot
    requires("counterparty", "counterparty:read")
    const statements = [
      requireActiveParty(actor.db, counterparty.id, "customer", issued_on),
      requireCustomerVersion(actor.db, counterparty.id, counterparty.revision, counterparty.name),
    ]
    if (contact !== null) {
      requires("contact", "contact:read")
      const subject = await readCounterpartySubject(actor, counterparty.id)
      if (subject === null) throw new HTTPException(404, { message: "counterparty_not_found" })
      if (!(await isSubjectContact(actor, contact, subject, issued_on)))
        throw new HTTPException(409, { message: "invoice_contact_mismatch" })
      statements.push(requireSubjectContact(actor.db, contact, subject, issued_on))
    }
    if (status === "issued") statements.push(requireTaxProfileVersion(actor.db, issuer.profile))
    if (basis?.type !== "contract") return statements
    requires("contract", "contract:read")
    const contract = { id: basis.contract_id, revision: basis.contract_revision }
    return [
      ...statements,
      requireActiveContract(actor.db, contract, counterparty.id, basis.period.starts_on),
      requireActiveContract(actor.db, contract, counterparty.id, basis.period.ends_on),
    ]
  }

  /** 入金を記録する版で、支払い手の取引先の版と名称が最新のままかを確かめる。 */
  const payer = async (payment: InvoicePaymentEntity) => {
    if (!payment.checksCounterparty) return []
    requires("counterparty", "counterparty:read")
    const { counterparty } = payment.snapshot
    return [
      requireCustomerVersion(actor.db, counterparty.id, counterparty.revision, counterparty.name),
    ]
  }

  const journal = prepareInvoiceJournal(actor, disabled, c.env.INVOICE_JOURNAL_ACCOUNTS)
  return {
    ...actor,
    invoice: {
      accountId: actor.accountId,
      authorize,
      draft,
      order,
      references,
      effects: journal.invoice,
    },
    payment: { references: payer, effects: journal.payment },
  }
}
