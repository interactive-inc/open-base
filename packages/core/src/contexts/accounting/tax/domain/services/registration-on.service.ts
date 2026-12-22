import type { TaxRegistration } from "@open-base/core/accounting/tax/domain/values/tax-profile-change.value"

export class RegistrationOnService {
  /**
   * 取引の日付に効力のあった登録。効力を生じた日を含み、効力を失う日を含まない。無ければnullで、
   * 呼び出し側は登録の無い相手として扱う。
   */
  registrationOn(registrations: readonly TaxRegistration[], on: string) {
    return (
      registrations.find(
        (registration) =>
          registration.effective_on <= on &&
          (registration.expires_on === null || on < registration.expires_on),
      ) ?? null
    )
  }
}
