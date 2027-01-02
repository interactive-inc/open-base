import { ConflictError } from "@open-base/core/lib/errors"
import type { ContractChangeValue } from "@open-base/core/contract/contract/domain/values/contract-change.value"
import { ContractTransitionService } from "@open-base/core/contract/contract/domain/services/contract-transition.service"

type Props = Readonly<{
  version: ContractChangeValue
  approval?: Readonly<{ procedure: string; application_number: number }> | undefined
  /** 直前の版に無く、この版で足した原本。保存のときに添付へ紐付ける。保存済みの版では空。 */
  addedDocuments: readonly ContractChangeValue["documents"][number][]
}>

/** 契約の版。どの版も変えず、締結前の直し、締結、変更、更新、訂正、解約、取消を新しい版として足す。 */
export class ContractEntity {
  readonly approval
  readonly version
  readonly addedDocuments

  constructor(props: Props) {
    this.approval = props.approval
    this.version = props.version
    this.addedDocuments = props.addedDocuments
    Object.freeze(this)
  }

  /** 最初の版。締結前の版か、初めから締結した版。 */
  static open(command: ContractChangeValue) {
    if (command.expected_revision !== 0) {
      return new ConflictError("contract_revision_conflict")
    }

    if (command.change.type !== "drafted" && command.change.type !== "concluded") {
      return new ConflictError("invalid_contract_transition")
    }

    return new ContractEntity({
      version: command.carriedFrom(null),
      addedDocuments: command.documents,
    })
  }

  /** 前の版から引き継いだ担当と原本の情報も承認する条件に含める。 */
  get approvalPayload() {
    return {
      contract_id: this.id,
      contract_revision: this.revision,
      contract_action: this.version.change.type,
      contract_terms: JSON.stringify(this.version),
    }
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 次の版。原本は足すだけで、前の版に結んだものを外さない。 */
  change(command: ContractChangeValue) {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("contract_revision_conflict")
    }

    if (this.version.status === "voided") {
      return new ConflictError("contract_voided")
    }

    if (command.id !== this.id || command.counterparty_id !== this.version.counterparty_id) {
      return new ConflictError("invalid_contract_transition")
    }

    const kept = this.version.documents.length
    const version = command.carriedFrom(this.version)

    if (
      !new ContractTransitionService().allowsTransition(this.version, version) ||
      JSON.stringify(command.documents.slice(0, kept)) !== JSON.stringify(this.version.documents)
    ) {
      return new ConflictError("invalid_contract_transition")
    }

    return new ContractEntity({ version, addedDocuments: command.documents.slice(kept) })
  }

  /** この版を足した依頼の再送か。省いた相手の担当は、この版が引き継いだものと比べる。 */
  isRecordOf(command: ContractChangeValue) {
    return this.version.equals(command.carriedFrom(this.version))
  }
}
