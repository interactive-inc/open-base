import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { prepareEmployedActor } from "@/api/http/prepare-employed-actor"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import type { CustomerPreparation } from "@open-base/core/external/counterparty/application/save-customer"
import type { CounterpartySubject } from "@open-base/core/external/counterparty/domain/customer-command"
import { isKnownPerson } from "@open-base/core/external/person/interface/queries/read-known-person"
import { requireKnownPerson } from "@open-base/core/external/person/interface/queries/require-known-person"
import { isKnownOrganization } from "@open-base/core/external/organization/interface/queries/read-known-organization"
import type { CustomerDeletionPreparation } from "@open-base/core/external/counterparty/application/delete-customer"
import { requireCounterpartyUnreferenced as requireUnreferencedByOpportunities } from "@open-base/core/commerce/opportunity/interface/queries/require-counterparty-unreferenced"
import { requireCounterpartyUnreferenced as requireUnreferencedByQuotations } from "@open-base/core/commerce/quotation/interface/queries/require-counterparty-unreferenced"
import { requireCounterpartyUnreferenced as requireUnreferencedByOrders } from "@open-base/core/commerce/order/interface/queries/require-counterparty-unreferenced"
import { requireCounterpartyUnreferenced as requireUnreferencedByContracts } from "@open-base/core/commerce/contract/interface/queries/require-counterparty-unreferenced"
import { requireCounterpartyUnreferenced as requireUnreferencedByPurchases } from "@open-base/core/commerce/purchase/interface/queries/require-counterparty-unreferenced"
import { requireCounterpartyUnreferenced as requireUnreferencedByInvoices } from "@open-base/core/accounting/invoice/interface/queries/require-counterparty-unreferenced"
import { requireCounterpartyUnreferenced as requireUnreferencedByExpenses } from "@open-base/core/accounting/expense/interface/queries/require-counterparty-unreferenced"
import { requireCounterpartyUnreferenced as requireUnreferencedByJournals } from "@open-base/core/accounting/journal/interface/queries/require-counterparty-unreferenced"
import { requireCounterpartyUnreferenced as requireUnreferencedByTaxProfiles } from "@open-base/core/accounting/tax/interface/queries/require-counterparty-unreferenced"
import { requireCounterpartyUnreferenced as requireUnreferencedByProjects } from "@open-base/core/work/project/interface/queries/require-counterparty-unreferenced"
import { requireCounterpartyUnreferenced as requireUnreferencedByLicenses } from "@open-base/core/asset/license/interface/queries/require-counterparty-unreferenced"
import { requireCounterpartyUnreferenced as requireUnreferencedByExtensions } from "@open-base/core/app/collection/interface/queries/require-counterparty-unreferenced"
import { requireExternalUnreferenced as requireUnreferencedByInquiries } from "@open-base/core/support/inquiry/interface/queries/require-external-unreferenced"
import { requireKnownOrganization } from "@open-base/core/external/organization/interface/queries/require-known-organization"

/**
 * 取引先の主体。在籍と権限をSystemとCompanyで確かめる。取引先が指す組織か人物は各所有者の公開操作で読み、同じ条件の
 * 文を保存と同じバッチに並べる。指す種類の機能が無効か、その参照の権限が無ければ書き込ませない。取引先を消すときは、
 * 取引先を指しうる各業務の公開の文で、どの版もその取引先を指していないことを削除と同じバッチで確かめる。機能が無効な
 * 業務の記録も確かめる。
 */
export async function prepareCounterpartyActor(
  c: Context<HonoEnv>,
  permission: "counterparty:read" | "counterparty:write",
) {
  const actor = await prepareEmployedActor(c, permission)
  const disabled = resolveDisabledFeatureKeys({
    enabledOptInApps: c.env.ENABLED_OPT_IN_APPS,
    disabledDefaultApps: c.env.DISABLED_DEFAULT_APPS,
  })
  const allow = (subject: CounterpartySubject) => {
    if (disabled.includes(subject.type) || !actor.permissionKeys.has(`${subject.type}:read`))
      throw new HTTPException(403, { message: "counterparty_subject_forbidden" })
  }
  const subjects: CustomerPreparation = {
    isKnownSubject: async (subject) => {
      allow(subject)
      return subject.type === "organization"
        ? isKnownOrganization(actor, subject.id)
        : isKnownPerson(actor, subject.id)
    },
    requireKnownSubject: (subject) => {
      allow(subject)
      return subject.type === "organization"
        ? requireKnownOrganization(actor.db, subject.id)
        : requireKnownPerson(actor.db, subject.id)
    },
  }
  const deletion: CustomerDeletionPreparation = {
    unreferenced: (id) => [
      requireUnreferencedByOpportunities(actor.db, id),
      requireUnreferencedByQuotations(actor.db, id),
      requireUnreferencedByOrders(actor.db, id),
      requireUnreferencedByContracts(actor.db, id),
      requireUnreferencedByPurchases(actor.db, id),
      requireUnreferencedByInvoices(actor.db, id),
      requireUnreferencedByExpenses(actor.db, id),
      requireUnreferencedByJournals(actor.db, id),
      requireUnreferencedByTaxProfiles(actor.db, id),
      requireUnreferencedByProjects(actor.db, id),
      requireUnreferencedByLicenses(actor.db, id),
      requireUnreferencedByExtensions(actor.db, id),
      requireUnreferencedByInquiries(actor.db, { type: "counterparty", id }),
    ],
  }
  return { ...actor, subjects, deletion }
}

/** 業務の失敗を応答の状態に写す。見つからない対象は404、それ以外は409にする。 */
export function counterpartyFailure(result: string): never {
  throw new HTTPException(result.endsWith("_not_found") ? 404 : 409, { message: result })
}
