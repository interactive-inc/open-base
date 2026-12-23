import { ConflictError, type ApplicationError } from "@open-base/core/lib/errors"
import { PrivacyProvisionValue } from "@open-base/core/compliance/privacy/domain/values/privacy-provision.value"
import { provisionRetentionRules } from "@open-base/core/compliance/privacy/lib/provision-retention-rules"

/** 形の規則。法の記録の作り方と記録事項に合わない組み合わせを拒む。 */
function shapeFailure(next: PrivacyProvisionValue, today: string): ApplicationError | null {
  if (next.first_provided_on > next.last_provided_on) {
    return new ConflictError("privacy_provision_dates_invalid")
  }
  if (next.recording_method === "each" && next.first_provided_on !== next.last_provided_on) {
    return new ConflictError("privacy_provision_dates_invalid")
  }
  if (next.last_provided_on > today) {
    return new ConflictError("privacy_provision_in_future")
  }
  // 契約書で代えられるのは本人の同意による提供（施行規則19条3項、23条3項）で、一括の記録はオプトアウトに使えない
  // （19条2項ただし書、23条2項ただし書）。
  const contract = next.recording_method === "contract"
  if (contract !== (next.contract_reference !== null)) {
    return new ConflictError("privacy_provision_method_invalid")
  }
  if (contract && next.legal_basis !== "consent") {
    return new ConflictError("privacy_provision_method_invalid")
  }
  if (next.recording_method === "bulk" && next.legal_basis === "opt_out") {
    return new ConflictError("privacy_provision_method_invalid")
  }
  // 受領では提供者の取得の経緯を確かめ（法30条1項2号）、オプトアウトによる受領では届出の公表を確かめる。
  const received = next.direction === "received"
  if (received !== (next.acquisition !== null)) {
    return new ConflictError("privacy_provision_acquisition_invalid")
  }
  if ((received && next.legal_basis === "opt_out") !== (next.opt_out_published !== null)) {
    return new ConflictError("privacy_provision_acquisition_invalid")
  }
  return null
}

/** 版を足すときに比べる、前の版の項目。 */
type PreviousPrivacyProvision = Readonly<{
  id: string
  expected_revision: number
  direction: "provided" | "received"
}>

type PrivacyProvisionCounterparty =
  | { type: "organization"; organization_id: string }
  | { type: "person"; person_id: string }
  | { type: "text"; name: string; address: string | null }
type PrivacyProvisionSubjects = (
  | { type: "person"; person_id: string }
  | { type: "employee"; employee_id: string }
  | { type: "text"; description: string }
)[]
type PrivacyProvisionAcquisition = {
  method: "other" | "declaration" | "document"
  description: string
} | null

type Props = Readonly<{
  id: string
  baseRevision: number
  direction: "provided" | "received"
  counterparty: PrivacyProvisionCounterparty
  counterpartyRepresentative: string | null
  country: string
  subjects: PrivacyProvisionSubjects
  dataItems: string[]
  legalBasis: "other" | "consent" | "opt_out" | "statutory_exception"
  recordingMethod: "each" | "bulk" | "contract"
  contractReference: string | null
  firstProvidedOn: string
  lastProvidedOn: string
  acquisition: PrivacyProvisionAcquisition
  optOutPublished: boolean | null
  reason: string
  retainUntil: string
}>

/**
 * 第三者提供か受領の記録の版。向きは最初の版から変えない。保存の期限は記録の作り方と最後の提供か受領の日から
 * `provisionRetainUntil` で決め、版を足すたびに計算し直す。記録は消さず、期限は保存の義務の終わりを示すだけにする。
 */
export class PrivacyProvisionEntity {
  readonly id
  readonly baseRevision
  readonly direction
  readonly counterparty
  readonly counterpartyRepresentative
  readonly country
  readonly subjects
  readonly dataItems
  readonly legalBasis
  readonly recordingMethod
  readonly contractReference
  readonly firstProvidedOn
  readonly lastProvidedOn
  readonly acquisition
  readonly optOutPublished
  readonly reason
  readonly retainUntil

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.direction = props.direction
    this.counterparty = props.counterparty
    this.counterpartyRepresentative = props.counterpartyRepresentative
    this.country = props.country
    this.subjects = props.subjects
    this.dataItems = props.dataItems
    this.legalBasis = props.legalBasis
    this.recordingMethod = props.recordingMethod
    this.contractReference = props.contractReference
    this.firstProvidedOn = props.firstProvidedOn
    this.lastProvidedOn = props.lastProvidedOn
    this.acquisition = props.acquisition
    this.optOutPublished = props.optOutPublished
    this.reason = props.reason
    this.retainUntil = props.retainUntil
    Object.freeze(this)
  }

  static change(
    previous: PreviousPrivacyProvision | null,
    input: PrivacyProvisionValue,
    today: string,
  ): PrivacyProvisionEntity | ApplicationError {
    const next = new PrivacyProvisionValue(input)

    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision) {
      return new ConflictError("privacy_provision_revision_conflict")
    }

    if (previous && (previous.id !== next.id || previous.direction !== next.direction)) {
      return new ConflictError("privacy_provision_direction_fixed")
    }

    const failure = shapeFailure(next, today)

    if (failure) {
      return failure
    }

    return new PrivacyProvisionEntity({
      id: next.id,
      baseRevision: next.expected_revision,
      direction: next.direction,
      counterparty: next.counterparty,
      counterpartyRepresentative: next.counterparty_representative,
      country: next.country,
      subjects: next.subjects,
      dataItems: next.data_items,
      legalBasis: next.legal_basis,
      recordingMethod: next.recording_method,
      contractReference: next.contract_reference,
      firstProvidedOn: next.first_provided_on,
      lastProvidedOn: next.last_provided_on,
      acquisition: next.acquisition,
      optOutPublished: next.opt_out_published,
      reason: next.reason,
      retainUntil: provisionRetentionRules.provisionRetainUntil(
        next.recording_method,
        next.last_provided_on,
      ),
    })
  }
}
