import type { EmployedActor } from "@open-base/core/company/organization/interface/queries/employed-actor-authorization"
import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import type { TaxProfileEntity } from "@open-base/core/accounting/tax/domain/entities/tax-profile.entity"
import { RequireCustomerVersion } from "@open-base/core/external/counterparty/interface/queries/require-customer-version"

/**
 * 消費税の主体。在籍と消費税の権限をSystemとCompanyで確かめる。取引先の登録情報は、取引先の台帳の
 * 公開操作で版と名称を版の追記と同じバッチで確かめ、取引先の機能と参照の権限が無ければ拒否する。
 */
export class TaxIntegration {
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

  readonly references = (profile: TaxProfileEntity) => {
    const { subject } = profile
    if (!profile.checksCounterparty || subject.type !== "counterparty") {
      return []
    }
    if (
      this.disabled.includes("counterparty") ||
      !this.actor.permissionKeys.has("counterparty:read")
    ) {
      throw new HTTPException(403, { message: "counterparty_reference_forbidden" })
    }
    const { counterparty_id, counterparty_revision, counterparty_name } = subject
    return [
      new RequireCustomerVersion(this.c).execute({
        id: counterparty_id,
        revision: counterparty_revision,
        name: counterparty_name,
      }),
    ]
  }
}
