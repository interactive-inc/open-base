import type { Context } from "@open-base/core/lib/database/execution-context"
import { RegistrationOnService } from "@open-base/core/accounting/tax/domain/services/registration-on.service"
import { TaxProfileRepository } from "@open-base/core/accounting/tax/infrastructure/repositories/tax-profile.repository"

/**
 * 自社と取引先の、取り消していない最新の登録情報を読む。読んだ版は監査に残る。結果の `profile` を
 * 計算の記録に固定し、保存するときは `requireTaxProfileVersion` で同じ版のままかを同じバッチで確かめる。
 */
export class TaxRegistrations {
  private readonly repository: TaxProfileRepository
  constructor(c: Context) {
    this.repository = new TaxProfileRepository(c)
    Object.freeze(this)
  }

  /** 自社の登録情報。登録番号、課税事業者か、請求書の端数処理。 */
  async self() {
    const found = await this.repository.findCurrent("self")

    return found ? { profile: { id: found.id, revision: found.revision }, ...found.snapshot } : null
  }

  /**
   * 自社がその日に適格請求書を交付できるか。発行者の名称、その日に効力のある登録番号、請求書の
   * 端数処理を返す。登録情報が無ければnull、その日に効力のある登録が無ければ `registration` がnull。
   */
  async issuerOn(on: string) {
    const found = await this.repository.findCurrent("self")

    if (!found) {
      return null
    }

    const registration = new RegistrationOnService().registrationOn(
      found.snapshot.registrations,
      on,
    )

    return {
      profile: { id: found.id, revision: found.revision },
      name: found.snapshot.name,
      registration_number: registration?.number ?? null,
      invoice_rounding: found.snapshot.invoice_rounding,
    }
  }

  /**
   * 取引の日付に、取引先が適格請求書の発行者だったか。登録情報が無いか、その日に効力のある登録が
   * 無ければ、登録の無い相手として扱う。
   */
  async supplierOn(counterpartyId: string, on: string) {
    const found = await this.repository.findCurrent(`counterparty:${counterpartyId}`)

    const registration = found
      ? new RegistrationOnService().registrationOn(found.snapshot.registrations, on)
      : null

    return {
      supplier: registration ? ("registered" as const) : ("unregistered" as const),
      registration,
      confirmation: found?.snapshot.confirmation ?? null,
      profile: found ? { id: found.id, revision: found.revision } : null,
    }
  }
}
