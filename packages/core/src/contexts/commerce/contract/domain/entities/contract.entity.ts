import { ConflictError } from "@open-base/core/lib/errors"
import type { ContractChangeValue } from "@open-base/core/commerce/contract/domain/values/contract-change.value"
import { ContractTransitionService } from "@open-base/core/commerce/contract/domain/services/contract-transition.service"

type Props = Readonly<{
  version: ContractChangeValue
  /** 直前の版に無く、この版で足した原本。保存のときに添付へ紐付ける。保存済みの版では空。 */
  addedDocuments: readonly ContractChangeValue["documents"][number][]
}>

/** 契約の版。締結した版は変えず、変更、更新、訂正、解約、取消を新しい版として足す。 */
export class ContractEntity {
  /** 一度に紐付ける原本の上限。添付の確認は一度に10件までを扱う。 */
  private static readonly MAX_ADDED_DOCUMENTS = 10

  readonly version
  readonly addedDocuments

  constructor(props: Props) {
    this.version = props.version
    this.addedDocuments = props.addedDocuments
    Object.freeze(this)
  }

  /** 締結した最初の版。 */
  static open(command: ContractChangeValue) {
    if (command.expected_revision !== 0) {
      return new ConflictError("contract_revision_conflict")
    }

    if (
      command.change.type !== "concluded" ||
      command.documents.length > ContractEntity.MAX_ADDED_DOCUMENTS
    ) {
      return new ConflictError("invalid_contract_transition")
    }

    return new ContractEntity({ version: command, addedDocuments: command.documents })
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
    const added = command.documents.slice(kept)

    if (
      !new ContractTransitionService().allowsTransition(this.version, command) ||
      JSON.stringify(command.documents.slice(0, kept)) !== JSON.stringify(this.version.documents) ||
      added.length > ContractEntity.MAX_ADDED_DOCUMENTS
    ) {
      return new ConflictError("invalid_contract_transition")
    }

    return new ContractEntity({ version: command, addedDocuments: added })
  }
}
