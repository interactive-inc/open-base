import type { EmployedActor } from "@open-base/core/company/organization/interface/queries/employed-actor-authorization"
import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import type { PurchaseEntity } from "@open-base/core/commerce/purchase/domain/entities/purchase.entity"
import { RequireActiveContract } from "@open-base/core/commerce/contract/interface/queries/require-active-contract"
import { RequireActiveParty } from "@open-base/core/external/counterparty/interface/queries/require-active-party"
import { RequireCustomerVersion } from "@open-base/core/external/counterparty/interface/queries/require-customer-version"

/**
 * 購買の版を保存する主体。発注の承認はSystemの申請と判断で、取引先と契約は各台帳の公開操作で
 * 確かめ、どれも版の追記と同じバッチで照合する。
 */
export class PurchaseReferences {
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
  get date() {
    return this.actor.now.toISOString().slice(0, 10)
  }
  readonly requireSupplierAndContract = (purchase: PurchaseEntity) => {
    const id = purchase.counterpartyId
    const counterparty_revision = purchase.counterpartyRevision
    const counterparty_name = purchase.counterpartyName
    const contract = purchase.contract
    if (
      this.disabled.includes("counterparty") ||
      !this.actor.permissionKeys.has("counterparty:read")
    ) {
      throw new HTTPException(403, { message: "counterparty_reference_forbidden" })
    }
    const counterparty = [
      new RequireActiveParty(this.c).execute({ id, role: "supplier", date: this.date }),
      new RequireCustomerVersion(this.c).execute({
        id,
        revision: counterparty_revision,
        name: counterparty_name,
      }),
    ]
    if (contract === null) {
      return counterparty
    }
    if (this.disabled.includes("contract") || !this.actor.permissionKeys.has("contract:read")) {
      throw new HTTPException(403, { message: "contract_reference_forbidden" })
    }
    return [
      ...counterparty,
      new RequireActiveContract(this.c).execute({ contract, counterpartyId: id, date: this.date }),
    ]
  }
}
