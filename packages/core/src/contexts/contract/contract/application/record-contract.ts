import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { ApprovedSubmission } from "@open-base/core/approval/workflow/domain/values/approved-submission.value"
import type { SubmissionEvidence } from "@open-base/core/approval/workflow/domain/values/submission-evidence.value"
import type { ContractRepository } from "@open-base/core/contract/contract/infrastructure/repositories/contract.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ContractEntity } from "@open-base/core/contract/contract/domain/entities/contract.entity"
import { ContractTransitionService } from "@open-base/core/contract/contract/domain/services/contract-transition.service"
import { ContractChangeValue } from "@open-base/core/contract/contract/domain/values/contract-change.value"

type Deps = Readonly<{
  contractRepository: ContractRepository
}>

type Props = Readonly<{
  prepare_approval?: true | undefined
  application_number?: number | undefined
  procedure?: string | undefined
  accountId?: string
  submission?: SubmissionEvidence | ApplicationError | null
  id: string
  expected_revision: number
  name: string
  reference: string | null
  counterparty_id: string
  counterparty_revision: number
  counterparty_name: string
  counterparty_role: "customer" | "supplier" | "partner"
  owner_employee_id: string | null
  /** 相手の担当の、社外の人物。省いた版は前の版のものを引き継ぎ、null で外す。 */
  counterparty_person_id?: string | null | undefined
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
  concluded_on: string | null
  starts_on: string
  ends_on: string | null
  renewal:
    | { type: "none" }
    | { type: "automatic"; term_months: number; notice_days: number }
    | { type: "negotiated"; notice_days: number }
  termination_notice_days: number | null
  pricing:
    | { method: "none" }
    | { method: "fixed"; currency: string; amount_minor: number; limit_orders?: boolean }
    | {
        method: "recurring"
        currency: string
        amount_minor: number
        interval: "monthly" | "quarterly" | "yearly"
      }
    | { method: "unit"; currency: string; unit_minor: number; unit: string }
  pricing_note: string | null
  obligations: { party: "self" | "counterparty"; description: string; due_on: string | null }[]
  terms: string | null
  documents: {
    attachment_id: string
    sha256: string
    file_name: string
    content_type: string
    byte_size: number
  }[]
  status: "draft" | "active" | "terminated" | "voided"
  termination: {
    notified_on: string
    terminated_on: string
    initiated_by: "self" | "counterparty" | "mutual"
  } | null
  change:
    | { type: "drafted" }
    | { type: "concluded" }
    | { type: "amended"; agreed_on: string; effective_on: string }
    | { type: "renewed"; decided_on: string }
    | { type: "corrected" }
    | { type: "terminated" }
    | { type: "voided" }
  reason: string
  key: string
  /** 取引先が利用中で、契約の役割が今日有効か。締結前の版と、新しく合意する版で使う。 */
  isCounterpartyActive: boolean
  /** 取引先の名前と版が最新か。取引先の版を直す訂正でも使う。 */
  isCounterpartyCurrent: boolean
  /** 担当の従業員が今日在籍しているか。担当を変えるときだけ使う。 */
  isOwnerActive: boolean
  /** 相手の担当を書いた版で、その人物が記録されているか。 */
  isCounterpartyPersonKnown: boolean
}>

/**
 * 契約の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。
 * 取引先は保存の前に確かめ、原本の添付は版の追記と同時に紐付ける。担当の従業員の在籍は、担当を変えるときだけ
 * 確かめるので、担当が退職した契約も、更新と解約を記録できる。相手の担当は、書いた版でだけ記録があることを確かめる。
 */
export class RecordContract {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new ContractChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      name: props.name,
      reference: props.reference,
      counterparty_id: props.counterparty_id,
      counterparty_revision: props.counterparty_revision,
      counterparty_name: props.counterparty_name,
      counterparty_role: props.counterparty_role,
      owner_employee_id: props.owner_employee_id,
      counterparty_person_id: props.counterparty_person_id,
      kind: props.kind,
      consumer: props.consumer,
      formation: props.formation,
      concluded_on: props.concluded_on,
      starts_on: props.starts_on,
      ends_on: props.ends_on,
      renewal: props.renewal,
      termination_notice_days: props.termination_notice_days,
      pricing: props.pricing,
      pricing_note: props.pricing_note,
      obligations: props.obligations,
      terms: props.terms,
      documents: props.documents,
      status: props.status,
      termination: props.termination,
      change: props.change,
      reason: props.reason,
    })

    const loaded = await this.deps.contractRepository.load(props.id, props.key)

    if (loaded.replay) {
      return !props.prepare_approval &&
        props.application_number === loaded.replay.approval?.application_number &&
        loaded.replay.isRecordOf(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const contract = loaded.latest ? loaded.latest.change(command) : ContractEntity.open(command)

    if (contract instanceof ApplicationError) {
      return contract
    }

    const previous = loaded.latest?.version ?? null
    const check = new ContractTransitionService().counterpartyCheck(previous, command)

    if (check === "active" && !props.isCounterpartyActive) {
      return new ConflictError("contract_counterparty_inactive")
    }

    if (check !== "none" && !props.isCounterpartyCurrent) {
      return new ConflictError("contract_counterparty_outdated")
    }

    if (command.changesOwner(previous) && !props.isOwnerActive) {
      return new ConflictError("contract_owner_unavailable")
    }

    if (typeof props.counterparty_person_id === "string" && !props.isCounterpartyPersonKnown) {
      return new ConflictError("contract_counterparty_person_unavailable")
    }

    if (command.status === "draft" || props.procedure === undefined) {
      if (props.prepare_approval || props.application_number !== undefined) {
        return new ConflictError("contract_approval_not_applicable")
      }

      return this.deps.contractRepository.save(contract, props.key)
    }

    if (props.prepare_approval && props.application_number === undefined && props.procedure) {
      return { procedure: props.procedure, approval_payload: contract.approvalPayload }
    }

    const approval = ApprovedSubmission.verify({
      procedure: props.procedure,
      author: props.accountId ?? "",
      submission: props.submission ?? null,
      submittedAt: loaded.recordedAt ?? "1970-01-01T00:00:00.000Z",
    })

    if (approval instanceof ApplicationError) {
      return approval
    }

    if (
      props.prepare_approval ||
      !props.accountId ||
      !approval.matches(props.application_number, contract.approvalPayload)
    ) {
      return new ConflictError("contract_approval_invalid")
    }

    return this.deps.contractRepository.save(
      new ContractEntity({
        version: contract.version,
        addedDocuments: contract.addedDocuments,
        approval: { procedure: props.procedure, application_number: approval.number },
      }),
      props.key,
    )
  }
}
