import { z } from "zod"
import {
  contractCommandSchema,
  contractFieldsSchema,
  isConsistentContract,
  type ContractCommand,
  type ContractDocument,
} from "@open-base/core/commerce/contract/domain/contract-command"
import { contractDeadline } from "@open-base/core/commerce/contract/domain/contract-deadline"
import {
  allowsTransition,
  counterpartyCheck,
} from "@open-base/core/commerce/contract/domain/contract-transition"

export const contractSnapshotSchema = contractFieldsSchema
  .extend({ deadline_on: z.iso.date().nullable() })
  .refine(isConsistentContract, "inconsistent contract")
export type ContractSnapshot = ContractCommand & { deadline_on: string | null }
export type ContractFailure =
  | "contract_revision_conflict"
  | "contract_voided"
  | "invalid_contract_transition"

/** 一度に紐付ける原本の上限。添付の確認は一度に10件までを扱う。 */
const MAX_ADDED_DOCUMENTS = 10

function addedDocuments(previous: ContractCommand | null, next: ContractCommand) {
  const kept = previous?.documents ?? []
  const carried = next.documents.slice(0, kept.length)
  if (JSON.stringify(carried) !== JSON.stringify(kept)) return null
  const added = next.documents.slice(kept.length)
  return added.length <= MAX_ADDED_DOCUMENTS ? added : null
}

/** 契約の版。締結した版は変えず、変更、更新、訂正、解約、取消を新しい版として足す。 */
export class ContractEntity {
  private constructor(
    readonly snapshot: Readonly<ContractSnapshot>,
    readonly addedDocuments: readonly ContractDocument[],
    readonly counterpartyCheck: "active" | "version" | "none",
  ) {
    Object.freeze(this)
  }

  static change(
    previous: ContractSnapshot | null,
    input: ContractCommand,
  ): ContractEntity | ContractFailure {
    const next = contractCommandSchema.parse(input)
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "contract_revision_conflict"
    if (previous?.status === "voided") return "contract_voided"
    if (previous && (previous.id !== next.id || previous.counterparty_id !== next.counterparty_id))
      return "invalid_contract_transition"
    const allowed = previous ? allowsTransition(previous, next) : next.change.type === "concluded"
    const added = addedDocuments(previous, next)
    if (!allowed || !added) return "invalid_contract_transition"
    const snapshot = contractSnapshotSchema.parse({ ...next, deadline_on: contractDeadline(next) })
    return new ContractEntity(snapshot, added, counterpartyCheck(previous, next))
  }
}
