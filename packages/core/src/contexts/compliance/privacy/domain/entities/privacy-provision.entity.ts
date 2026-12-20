import {
  privacyProvisionCommandSchema,
  type PrivacyProvisionCommand,
  type StoredPrivacyProvision,
} from "@open-base/core/compliance/privacy/domain/privacy-command"
import { provisionRetainUntil } from "@open-base/core/compliance/privacy/domain/values/provision-retention.value"

export type PrivacyProvisionFailure =
  | "privacy_provision_revision_conflict"
  | "privacy_provision_direction_fixed"
  | "privacy_provision_dates_invalid"
  | "privacy_provision_in_future"
  | "privacy_provision_method_invalid"
  | "privacy_provision_acquisition_invalid"

/** 形の規則。法の記録の作り方と記録事項に合わない組み合わせを拒む。 */
function shapeFailure(
  next: PrivacyProvisionCommand,
  today: string,
): PrivacyProvisionFailure | null {
  if (next.first_provided_on > next.last_provided_on) return "privacy_provision_dates_invalid"
  if (next.recording_method === "each" && next.first_provided_on !== next.last_provided_on)
    return "privacy_provision_dates_invalid"
  if (next.last_provided_on > today) return "privacy_provision_in_future"
  // 契約書で代えられるのは本人の同意による提供（施行規則19条3項、23条3項）で、一括の記録はオプトアウトに使えない
  // （19条2項ただし書、23条2項ただし書）。
  const contract = next.recording_method === "contract"
  if (contract !== (next.contract_reference !== null)) return "privacy_provision_method_invalid"
  if (contract && next.legal_basis !== "consent") return "privacy_provision_method_invalid"
  if (next.recording_method === "bulk" && next.legal_basis === "opt_out")
    return "privacy_provision_method_invalid"
  // 受領では提供者の取得の経緯を確かめ（法30条1項2号）、オプトアウトによる受領では届出の公表を確かめる。
  const received = next.direction === "received"
  if (received !== (next.acquisition !== null)) return "privacy_provision_acquisition_invalid"
  if ((received && next.legal_basis === "opt_out") !== (next.opt_out_published !== null))
    return "privacy_provision_acquisition_invalid"
  return null
}

/**
 * 第三者提供か受領の記録の版。向きは最初の版から変えない。保存の期限は記録の作り方と最後の提供か受領の日から
 * `provisionRetainUntil` で決め、版を足すたびに計算し直す。記録は消さず、期限は保存の義務の終わりを示すだけにする。
 */
export class PrivacyProvisionEntity {
  private constructor(readonly snapshot: Readonly<StoredPrivacyProvision>) {
    Object.freeze(this)
  }

  static change(
    previous: StoredPrivacyProvision | null,
    input: PrivacyProvisionCommand,
    today: string,
  ): PrivacyProvisionEntity | PrivacyProvisionFailure {
    const next = privacyProvisionCommandSchema.parse(input)
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "privacy_provision_revision_conflict"
    if (previous && (previous.id !== next.id || previous.direction !== next.direction))
      return "privacy_provision_direction_fixed"
    const failure = shapeFailure(next, today)
    if (failure) return failure
    return new PrivacyProvisionEntity(
      Object.freeze({
        ...next,
        retain_until: provisionRetainUntil(next.recording_method, next.last_provided_on),
      }),
    )
  }
}
