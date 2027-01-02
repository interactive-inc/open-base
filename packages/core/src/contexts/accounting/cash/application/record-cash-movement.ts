import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { CashAccountRepository } from "@open-base/core/accounting/cash/infrastructure/repositories/cash-account.repository"
import type { CashMovementRepository } from "@open-base/core/accounting/cash/infrastructure/repositories/cash-movement.repository"
import { CashMovementChangeValue } from "@open-base/core/accounting/cash/domain/values/cash-movement-change.value"
import { CashMovementEntity } from "@open-base/core/accounting/cash/domain/entities/cash-movement.entity"

type Deps = Readonly<{
  cashAccountRepository: CashAccountRepository
  cashMovementRepository: CashMovementRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  account_id: string
  moved_on: string
  amount_minor: number
  description: string
  payment_request_id: string | null
  status: "recorded" | "voided"
  reason: string
  key: string
  /** 会社の今日の日付。 */
  today: string
  /** 指した支払依頼の、承認した額と通貨。承認されていないか、読めないか、指していなければ null。 */
  approvedPaymentRequest: Readonly<{ currency: string; amount_minor: number }> | null
}>

/**
 * 入出金の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば断る。動いた後の事実だけを書くので、先の日は
 * 受けない。支払依頼を指す出金は、承認した依頼と同じ通貨で、合計が承認した額を超えないことを確かめる。取り消しでは確かめない。
 */
export class RecordCashMovement {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new CashMovementChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      account_id: props.account_id,
      moved_on: props.moved_on,
      amount_minor: props.amount_minor,
      description: props.description,
      payment_request_id: props.payment_request_id,
      status: props.status,
      reason: props.reason,
    })

    const loaded = await this.deps.cashMovementRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.version.equals(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((loaded.latest?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("cash_movement_revision_conflict")
    }

    const movement = loaded.latest
      ? loaded.latest.change(command)
      : CashMovementEntity.open(command)

    if (movement instanceof ApplicationError) {
      return movement
    }

    if (command.status === "voided") {
      return this.deps.cashMovementRepository.save(movement, props.key, null)
    }

    if (command.moved_on > props.today) {
      return new ConflictError("cash_movement_in_future")
    }

    const account = await this.deps.cashAccountRepository.find(command.account_id)

    if (!account || (!loaded.latest && !account.isOpen)) {
      return new ConflictError("cash_account_unavailable")
    }

    if (command.payment_request_id === null) {
      return this.deps.cashMovementRepository.save(movement, props.key, null)
    }

    if (
      !props.approvedPaymentRequest ||
      props.approvedPaymentRequest.currency !== account.version.currency
    ) {
      return new ConflictError("cash_movement_payment_request_unavailable")
    }

    if (
      !(await this.deps.cashMovementRepository.isWithinApproved(
        command,
        props.approvedPaymentRequest.amount_minor,
      ))
    ) {
      return new ConflictError("cash_movement_exceeds_payment_request")
    }

    return this.deps.cashMovementRepository.save(
      movement,
      props.key,
      props.approvedPaymentRequest.amount_minor,
    )
  }
}
