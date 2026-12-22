import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { EmployedActor } from "@open-base/core/company/organization/interface/queries/employed-actor-authorization"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { createInvoiceJournalWriter } from "@/api/http/accounting/invoice-journal-writer"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import type { InvoiceChangeValue } from "@open-base/core/accounting/invoice/domain/values/invoice-change.value"
import type { InvoiceEntity } from "@open-base/core/accounting/invoice/domain/entities/invoice.entity"
import type { InvoicePaymentEntity } from "@open-base/core/accounting/invoice/domain/entities/invoice-payment.entity"
import type { InvoiceDrafting } from "@open-base/core/accounting/invoice/application/record-invoice"
import { TaxCalculator } from "@open-base/core/accounting/tax/interface/operations/open-tax-calculator"
import { TaxRegistrations } from "@open-base/core/accounting/tax/interface/operations/open-tax-registrations"
import { RequireTaxProfileVersion } from "@open-base/core/accounting/tax/interface/queries/require-tax-profile-version"
import { ReadOrderAgreement } from "@open-base/core/commerce/order/interface/queries/read-order-agreement"
import { RequireActiveContract } from "@open-base/core/commerce/contract/interface/queries/require-active-contract"
import { RequireActiveParty } from "@open-base/core/external/counterparty/interface/queries/require-active-party"
import { RequireCustomerVersion } from "@open-base/core/external/counterparty/interface/queries/require-customer-version"
import { ReadCounterpartySubject } from "@open-base/core/external/counterparty/interface/queries/read-counterparty-subject"
import { IsSubjectContact } from "@open-base/core/external/contact/interface/queries/is-subject-contact"
import { RequireSubjectContact } from "@open-base/core/external/contact/interface/queries/require-subject-contact"

/**
 * 請求と入金の主体。在籍と請求の権限をSystemとCompanyで確かめる。交付と取消はSystemの申請と判断で、
 * 本人以外の承認を確かめる。発行者と税額は消費税の公開操作で、取引先、受注、契約は各所有者の公開操作で
 * 求め、どれも版の追記と同じバッチで照合する。送る相手の連絡先は、取引先の主体を取引先の公開操作で読み、連絡先の
 * 公開操作で主体のものかを同じバッチで照合する。仕訳の下書きは仕訳の公開操作で同じバッチに並べる。
 */
export class InvoiceIntegration {
  private readonly disabled: ReturnType<typeof resolveDisabledFeatureKeys>
  constructor(
    private readonly c: Context<HonoEnv>,
    private readonly actor: EmployedActor,
  ) {
    this.disabled = resolveDisabledFeatureKeys({
      enabledOptInApps: c.env.ENABLED_OPT_IN_APPS,
      disabledDefaultApps: c.env.DISABLED_DEFAULT_APPS,
    })
  }
  get accountId() {
    return this.actor.accountId
  }
  get journal() {
    return createInvoiceJournalWriter(
      this.c,
      this.actor,
      this.disabled,
      this.c.env.INVOICE_JOURNAL_ACCOUNTS,
    )
  }
  get effects() {
    return this.journal.invoice
  }

  private readonly requires = (feature: string, key: string) => {
    if (this.disabled.includes(feature) || !this.actor.permissionKeys.has(key)) {
      throw new HTTPException(403, { message: `${feature}_reference_forbidden` })
    }
  }

  /** 申請番号の承認を、申請した人と、承認する版の前の版を記録した時刻で確かめる。 */
  readonly authorize = async (number: number, author: string, submittedAt: string) => {
    return this.c.var.verifyApproval({
      subject: "invoice",
      procedure: this.c.env.INVOICE_APPROVAL_PROCEDURE,
      number,
      author,
      submittedAt,
      accountId: this.actor.accountId,
      at: this.actor.now,
    })
  }

  /**
   * 交付の日に効力のある自社の登録番号と、自社の端数処理で、一枚の請求書の税額を税率ごとに一回だけ
   * 端数処理して計算する。読んだ登録情報の版が保存の時まで変わらないことを確かめる。
   */
  readonly draft = async (
    invoice: InvoiceChangeValue,
  ): Promise<InvoiceDrafting<D1PreparedStatement>> => {
    this.requires("tax", "tax:read")
    const issuer = await new TaxRegistrations(withRevisionAccess(this.c, this.actor)).issuerOn(
      invoice.issued_on,
    )
    if (!issuer?.registration_number) {
      return new ConflictError("invoice_issuer_unregistered")
    }
    if (issuer.invoice_rounding === null) {
      return new ConflictError("invoice_tax_rounding_unset")
    }
    const tax = new TaxCalculator().invoice({
      currency: "JPY",
      price_basis: invoice.price_basis,
      rounding: issuer.invoice_rounding,
      lines: invoice.lines.map((line) => ({ amount_minor: line.amount_minor, ...line.tax })),
    })
    if (tax instanceof ApplicationError) {
      return new ConflictError("invoice_tax_invalid", undefined, { cause: tax })
    }
    return {
      issuer: {
        name: issuer.name,
        registration_number: issuer.registration_number,
        profile: issuer.profile,
      },
      tax,
      guards: [new RequireTaxProfileVersion(this.c).execute(issuer.profile)],
    }
  }

  /** 確定して取り消していない受注の合意した条件。 */
  readonly order = async (id: string) => {
    this.requires("order", "order:read")
    return new ReadOrderAgreement(this.c).execute({ id })
  }

  /**
   * 下書き、訂正、交付の版で、受け手の取引先が利用中の顧客で、版と名称が最新のままかを確かめる。
   * 契約から作る請求書は、請求する期間の初日と末日に契約が有効かを確かめる。交付の版では、下書きで
   * 読んだ発行者の登録情報の版が変わっていないかも確かめる。送る相手の連絡先を指すときは、取引先の主体の連絡先で、
   * 指す版が最新で、取り消されておらず、交付の日に有効かを確かめる。
   */
  readonly references = async (invoice: InvoiceEntity) => {
    if (!invoice.checksReferences) {
      return []
    }
    const { counterparty, contact, basis, issuedOn: issued_on, issuer, status } = invoice
    this.requires("counterparty", "counterparty:read")
    const statements = [
      new RequireActiveParty(this.c).execute({
        id: counterparty.id,
        role: "customer",
        date: issued_on,
      }),
      new RequireCustomerVersion(this.c).execute({
        id: counterparty.id,
        revision: counterparty.revision,
        name: counterparty.name,
      }),
    ]
    if (contact !== null) {
      this.requires("contact", "contact:read")
      const subject = await new ReadCounterpartySubject(
        withRevisionAccess(this.c, this.actor),
      ).execute({ id: counterparty.id })
      if (subject === null) {
        throw new HTTPException(404, { message: "counterparty_not_found" })
      }
      if (
        !(await new IsSubjectContact(withRevisionAccess(this.c, this.actor)).execute({
          contact,
          subject,
          on: issued_on,
        }))
      ) {
        throw new HTTPException(409, { message: "invoice_contact_mismatch" })
      }
      statements.push(
        new RequireSubjectContact(this.c).execute({ contact, subject, on: issued_on }),
      )
    }
    if (status === "issued") {
      statements.push(new RequireTaxProfileVersion(this.c).execute(issuer.profile))
    }
    if (basis?.type !== "contract") {
      return statements
    }
    this.requires("contract", "contract:read")
    const contract = { id: basis.contract_id, revision: basis.contract_revision }
    return [
      ...statements,
      new RequireActiveContract(this.c).execute({
        contract,
        counterpartyId: counterparty.id,
        date: basis.period.starts_on,
      }),
      new RequireActiveContract(this.c).execute({
        contract,
        counterpartyId: counterparty.id,
        date: basis.period.ends_on,
      }),
    ]
  }

  /** 入金を記録する版で、支払い手の取引先の版と名称が最新のままかを確かめる。 */
  readonly payer = async (payment: InvoicePaymentEntity) => {
    if (!payment.checksCounterparty) {
      return []
    }
    this.requires("counterparty", "counterparty:read")
    const { counterparty } = payment
    return [
      new RequireCustomerVersion(this.c).execute({
        id: counterparty.id,
        revision: counterparty.revision,
        name: counterparty.name,
      }),
    ]
  }
}
