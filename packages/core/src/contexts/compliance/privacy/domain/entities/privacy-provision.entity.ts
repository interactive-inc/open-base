import { ConflictError, type ApplicationError } from "@open-base/core/lib/errors"
import { sameJson } from "@open-base/core/lib/utils"
import type { PrivacyProvisionValue } from "@open-base/core/compliance/privacy/domain/values/privacy-provision.value"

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
 * 決め、版を足すたびに計算し直す。記録は消さず、期限は保存の義務の終わりを示すだけにする。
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

  /** この版の番号。 */
  get revision() {
    return this.baseRevision + 1
  }

  /** 最初の版を作る。 */
  static open(
    command: PrivacyProvisionValue,
    today: string,
  ): PrivacyProvisionEntity | ApplicationError {
    if (command.expected_revision !== 0) {
      return new ConflictError("privacy_provision_revision_conflict")
    }

    return shapeFailure(command, today) ?? PrivacyProvisionEntity.from(command, command.retainUntil)
  }

  /** この版に続く版を作る。 */
  change(command: PrivacyProvisionValue, today: string): PrivacyProvisionEntity | ApplicationError {
    if (this.revision !== command.expected_revision) {
      return new ConflictError("privacy_provision_revision_conflict")
    }

    if (this.id !== command.id || this.direction !== command.direction) {
      return new ConflictError("privacy_provision_direction_fixed")
    }

    return shapeFailure(command, today) ?? PrivacyProvisionEntity.from(command, command.retainUntil)
  }

  /** 送られた内容のとおりの版。保存した版を読み戻すときは、その版を保存したときの期限を渡す。 */
  static from(command: PrivacyProvisionValue, retainUntil: string) {
    return new PrivacyProvisionEntity({
      id: command.id,
      baseRevision: command.expected_revision,
      direction: command.direction,
      counterparty: command.counterparty,
      counterpartyRepresentative: command.counterparty_representative,
      country: command.country,
      subjects: command.subjects,
      dataItems: command.data_items,
      legalBasis: command.legal_basis,
      recordingMethod: command.recording_method,
      contractReference: command.contract_reference,
      firstProvidedOn: command.first_provided_on,
      lastProvidedOn: command.last_provided_on,
      acquisition: command.acquisition,
      optOutPublished: command.opt_out_published,
      reason: command.reason,
      retainUntil,
    })
  }

  /** 同じ冪等キーで送られた内容が、この版と同じか。保存の期限は計算した値なので比べない。 */
  isSameAs(command: PrivacyProvisionValue) {
    return sameJson(this, PrivacyProvisionEntity.from(command, this.retainUntil))
  }
}
