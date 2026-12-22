import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import type { EmployedActor } from "@open-base/core/company/organization/interface/queries/employed-actor-authorization"
import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import type { CustomerReferences } from "@open-base/core/external/counterparty/application/record-customer"
import type { CounterpartySubject } from "@open-base/core/external/counterparty/domain/values/customer-change.value"
import { IsKnownPerson } from "@open-base/core/external/person/interface/queries/read-known-person"
import { RequireKnownPerson } from "@open-base/core/external/person/interface/queries/require-known-person"
import { IsKnownOrganization } from "@open-base/core/external/organization/interface/queries/read-known-organization"
import type { CustomerDeletionReferences } from "@open-base/core/external/counterparty/application/delete-customer"
import { RequireCounterpartyUnreferencedByOpportunities } from "@open-base/core/commerce/opportunity/interface/queries/require-counterparty-unreferenced-by-opportunities"
import { RequireCounterpartyUnreferencedByQuotations } from "@open-base/core/commerce/quotation/interface/queries/require-counterparty-unreferenced-by-quotations"
import { RequireCounterpartyUnreferencedByOrders } from "@open-base/core/commerce/order/interface/queries/require-counterparty-unreferenced-by-orders"
import { RequireCounterpartyUnreferencedByContracts } from "@open-base/core/commerce/contract/interface/queries/require-counterparty-unreferenced-by-contracts"
import { RequireCounterpartyUnreferencedByPurchases } from "@open-base/core/commerce/purchase/interface/queries/require-counterparty-unreferenced-by-purchases"
import { RequireCounterpartyUnreferencedByInvoices } from "@open-base/core/accounting/invoice/interface/queries/require-counterparty-unreferenced-by-invoices"
import { RequireCounterpartyUnreferencedByExpenses } from "@open-base/core/accounting/expense/interface/queries/require-counterparty-unreferenced-by-expenses"
import { RequireCounterpartyUnreferencedByJournals } from "@open-base/core/accounting/journal/interface/queries/require-counterparty-unreferenced-by-journals"
import { RequireCounterpartyUnreferencedByTaxProfiles } from "@open-base/core/accounting/tax/interface/queries/require-counterparty-unreferenced-by-tax-profiles"
import { RequireCounterpartyUnreferencedByProjects } from "@open-base/core/work/project/interface/queries/require-counterparty-unreferenced-by-projects"
import { RequireCounterpartyUnreferencedByLicenses } from "@open-base/core/asset/license/interface/queries/require-counterparty-unreferenced-by-licenses"
import { RequireCounterpartyUnreferencedByExtensions } from "@open-base/core/app/collection/interface/queries/require-counterparty-unreferenced-by-extensions"
import { RequireExternalUnreferencedByInquiries } from "@open-base/core/support/inquiry/interface/queries/require-external-unreferenced-by-inquiries"
import { RequireKnownOrganization } from "@open-base/core/external/organization/interface/queries/require-known-organization"

/**
 * 取引先の主体。在籍と権限をSystemとCompanyで確かめる。取引先が指す組織か人物は各所有者の公開操作で読み、同じ条件の
 * 文を保存と同じバッチに並べる。指す種類の機能が無効か、その参照の権限が無ければ書き込ませない。取引先を消すときは、
 * 取引先を指しうる各業務の公開の文で、どの版もその取引先を指していないことを削除と同じバッチで確かめる。機能が無効な
 * 業務の記録も確かめる。
 */
export class CounterpartyReferences {
  constructor(
    private readonly c: Context<HonoEnv>,
    private readonly actor: EmployedActor,
  ) {}
  get disabled() {
    return resolveDisabledFeatureKeys({
      enabledOptInApps: this.c.env.ENABLED_OPT_IN_APPS,
      disabledDefaultApps: this.c.env.DISABLED_DEFAULT_APPS,
    })
  }
  readonly allow = (subject: CounterpartySubject) => {
    if (
      this.disabled.includes(subject.type) ||
      !this.actor.permissionKeys.has(`${subject.type}:read`)
    ) {
      throw new HTTPException(403, { message: "counterparty_subject_forbidden" })
    }
  }
  get subjects(): CustomerReferences<D1PreparedStatement> {
    return {
      isKnownSubject: async (subject) => {
        this.allow(subject)

        return subject.type === "organization"
          ? new IsKnownOrganization(withRevisionAccess(this.c, this.actor)).execute({
              id: subject.id,
            })
          : new IsKnownPerson(withRevisionAccess(this.c, this.actor)).execute({ id: subject.id })
      },
      requireKnownSubject: (subject) => {
        this.allow(subject)

        return subject.type === "organization"
          ? new RequireKnownOrganization(this.c).execute({ id: subject.id })
          : new RequireKnownPerson(this.c).execute({ id: subject.id })
      },
    }
  }
  get deletion(): CustomerDeletionReferences<D1PreparedStatement> {
    return {
      unreferenced: (id) => [
        new RequireCounterpartyUnreferencedByOpportunities(this.c).execute({ counterpartyId: id }),
        new RequireCounterpartyUnreferencedByQuotations(this.c).execute({ counterpartyId: id }),
        new RequireCounterpartyUnreferencedByOrders(this.c).execute({ counterpartyId: id }),
        new RequireCounterpartyUnreferencedByContracts(this.c).execute({ counterpartyId: id }),
        new RequireCounterpartyUnreferencedByPurchases(this.c).execute({ counterpartyId: id }),
        new RequireCounterpartyUnreferencedByInvoices(this.c).execute({ counterpartyId: id }),
        new RequireCounterpartyUnreferencedByExpenses(this.c).execute({ counterpartyId: id }),
        new RequireCounterpartyUnreferencedByJournals(this.c).execute({ counterpartyId: id }),
        new RequireCounterpartyUnreferencedByTaxProfiles(this.c).execute({ counterpartyId: id }),
        new RequireCounterpartyUnreferencedByProjects(this.c).execute({ counterpartyId: id }),
        new RequireCounterpartyUnreferencedByLicenses(this.c).execute({ counterpartyId: id }),
        new RequireCounterpartyUnreferencedByExtensions(
          withRevisionAccess(this.c, this.actor),
        ).execute({ counterpartyId: id }),
        new RequireExternalUnreferencedByInquiries(this.c).execute({
          type: "counterparty",
          id,
        }),
      ],
    }
  }
}
