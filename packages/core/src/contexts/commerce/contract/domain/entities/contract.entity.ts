import { ConflictError } from "@open-base/core/lib/errors"
import { z } from "zod"
import {
  type ContractCommand,
  type ContractDocument,
  ContractChangeValue,
} from "@open-base/core/commerce/contract/domain/values/contract-change.value"
import { ContractDeadlineService } from "@open-base/core/commerce/contract/domain/services/contract-deadline.service"
import { ContractTransitionService } from "@open-base/core/commerce/contract/domain/services/contract-transition.service"

export const contractSnapshotSchema = ContractChangeValue.fieldsSchema
  .extend({ deadline_on: z.iso.date().nullable() })
  .refine(ContractChangeValue.isConsistent, "inconsistent contract")
export type ContractSnapshot = ContractCommand & { deadline_on: string | null }
/** 一度に紐付ける原本の上限。添付の確認は一度に10件までを扱う。 */
const MAX_ADDED_DOCUMENTS = 10

function addedDocuments(previous: ContractCommand | null, next: ContractCommand) {
  const kept = previous?.documents ?? []
  const carried = next.documents.slice(0, kept.length)
  if (JSON.stringify(carried) !== JSON.stringify(kept)) {
    return null
  }
  const added = next.documents.slice(kept.length)
  return added.length <= MAX_ADDED_DOCUMENTS ? added : null
}

type Props = Readonly<{
  id: string
  expectedRevision: number
  name: string
  reference: string | null
  counterpartyId: string
  counterpartyRevision: number
  counterpartyName: string
  counterpartyRole: "supplier" | "customer" | "partner"
  kind:
    | "other"
    | "sale"
    | "contracting"
    | "quasi_mandate"
    | "dispatch"
    | "license"
    | "lease"
    | "nondisclosure"
    | "master"
  consumer: boolean
  formation: "electronic" | "paper"
  concludedOn: string
  startsOn: string
  endsOn: string | null
  renewal:
    | { type: "none" }
    | { type: "automatic"; term_months: number; notice_days: number }
    | { type: "negotiated"; notice_days: number }
  terminationNoticeDays: number | null
  pricing:
    | { method: "none" }
    | { method: "fixed"; currency: string; amount_minor: number }
    | {
        method: "recurring"
        currency: string
        amount_minor: number
        interval: "monthly" | "quarterly" | "yearly"
      }
    | { method: "unit"; currency: string; unit_minor: number; unit: string }
  pricingNote: string | null
  obligations: {
    party: "counterparty" | "self"
    description: string
    due_on: string | null
  }[]
  terms: string
  documents: {
    attachment_id: string
    sha256: string
    file_name: string
    content_type: string
    byte_size: number
  }[]
  status: "active" | "voided" | "terminated"
  termination: {
    notified_on: string
    terminated_on: string
    initiated_by: "counterparty" | "self" | "mutual"
  } | null
  change:
    | { type: "concluded" }
    | { type: "amended"; agreed_on: string; effective_on: string }
    | { type: "renewed"; decided_on: string }
    | { type: "corrected" }
    | { type: "terminated" }
    | { type: "voided" }
  reason: string
  deadlineOn: string | null
  addedDocuments: readonly ContractDocument[]
  counterpartyCheck: "active" | "version" | "none"
}>

/** 契約の版。締結した版は変えず、変更、更新、訂正、解約、取消を新しい版として足す。 */
export class ContractEntity {
  readonly id
  readonly expectedRevision
  readonly name
  readonly reference
  readonly counterpartyId
  readonly counterpartyRevision
  readonly counterpartyName
  readonly counterpartyRole
  readonly kind
  readonly consumer
  readonly formation
  readonly concludedOn
  readonly startsOn
  readonly endsOn
  readonly renewal
  readonly terminationNoticeDays
  readonly pricing
  readonly pricingNote
  readonly obligations
  readonly terms
  readonly documents
  readonly status
  readonly termination
  readonly change
  readonly reason
  readonly deadlineOn
  readonly addedDocuments
  readonly counterpartyCheck

  private constructor(props: Props) {
    this.id = props.id
    this.expectedRevision = props.expectedRevision
    this.name = props.name
    this.reference = props.reference
    this.counterpartyId = props.counterpartyId
    this.counterpartyRevision = props.counterpartyRevision
    this.counterpartyName = props.counterpartyName
    this.counterpartyRole = props.counterpartyRole
    this.kind = props.kind
    this.consumer = props.consumer
    this.formation = props.formation
    this.concludedOn = props.concludedOn
    this.startsOn = props.startsOn
    this.endsOn = props.endsOn
    this.renewal = props.renewal
    this.terminationNoticeDays = props.terminationNoticeDays
    this.pricing = props.pricing
    this.pricingNote = props.pricingNote
    this.obligations = props.obligations
    this.terms = props.terms
    this.documents = props.documents
    this.status = props.status
    this.termination = props.termination
    this.change = props.change
    this.reason = props.reason
    this.deadlineOn = props.deadlineOn
    this.addedDocuments = props.addedDocuments
    this.counterpartyCheck = props.counterpartyCheck
    Object.freeze(this)
  }

  static change(
    previous: ContractSnapshot | null,
    input: ContractCommand,
  ): ContractEntity | ConflictError {
    const next = new ContractChangeValue(input)

    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision) {
      return new ConflictError("contract_revision_conflict")
    }

    if (previous?.status === "voided") {
      return new ConflictError("contract_voided")
    }

    if (
      previous &&
      (previous.id !== next.id || previous.counterparty_id !== next.counterparty_id)
    ) {
      return new ConflictError("invalid_contract_transition")
    }

    const allowed = previous
      ? new ContractTransitionService().allowsTransition(previous, next)
      : next.change.type === "concluded"

    const added = addedDocuments(previous, next)

    if (!allowed || !added) {
      return new ConflictError("invalid_contract_transition")
    }

    const snapshot = contractSnapshotSchema.parse({
      id: next.id,
      expected_revision: next.expected_revision,
      name: next.name,
      reference: next.reference,
      counterparty_id: next.counterparty_id,
      counterparty_revision: next.counterparty_revision,
      counterparty_name: next.counterparty_name,
      counterparty_role: next.counterparty_role,
      kind: next.kind,
      consumer: next.consumer,
      formation: next.formation,
      concluded_on: next.concluded_on,
      starts_on: next.starts_on,
      ends_on: next.ends_on,
      renewal: next.renewal,
      termination_notice_days: next.termination_notice_days,
      pricing: next.pricing,
      pricing_note: next.pricing_note,
      obligations: next.obligations,
      terms: next.terms,
      documents: next.documents,
      status: next.status,
      termination: next.termination,
      change: next.change,
      reason: next.reason,
      deadline_on: new ContractDeadlineService().contractDeadline(next),
    })

    return new ContractEntity({
      id: snapshot.id,
      expectedRevision: snapshot.expected_revision,
      name: snapshot.name,
      reference: snapshot.reference,
      counterpartyId: snapshot.counterparty_id,
      counterpartyRevision: snapshot.counterparty_revision,
      counterpartyName: snapshot.counterparty_name,
      counterpartyRole: snapshot.counterparty_role,
      kind: snapshot.kind,
      consumer: snapshot.consumer,
      formation: snapshot.formation,
      concludedOn: snapshot.concluded_on,
      startsOn: snapshot.starts_on,
      endsOn: snapshot.ends_on,
      renewal: snapshot.renewal,
      terminationNoticeDays: snapshot.termination_notice_days,
      pricing: snapshot.pricing,
      pricingNote: snapshot.pricing_note,
      obligations: snapshot.obligations,
      terms: snapshot.terms,
      documents: snapshot.documents,
      status: snapshot.status,
      termination: snapshot.termination,
      change: snapshot.change,
      reason: snapshot.reason,
      deadlineOn: snapshot.deadline_on,
      addedDocuments: added,
      counterpartyCheck: new ContractTransitionService().counterpartyCheck(previous, next),
    })
  }
}
