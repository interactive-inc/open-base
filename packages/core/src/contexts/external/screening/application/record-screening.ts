import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { ScreeningRepository } from "@open-base/core/external/screening/infrastructure/repositories/screening.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ScreeningChangeValue } from "@open-base/core/external/screening/domain/values/screening-change.value"
import { ScreeningEntity } from "@open-base/core/external/screening/domain/entities/screening.entity"

type Deps = Readonly<{
  screeningRepository: ScreeningRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  subject: { type: "organization" | "person"; id: string }
  status: "requested" | "completed" | "cancelled"
  result: "clear" | "concern" | null
  checked_on: string | null
  valid_until: string | null
  method: string | null
  note: string | null
  reason: string
  key: string
  today: string
  /** 最初の版で、相手の組織か人物が記録されているか。 */
  isSubjectKnown: boolean
}>

/**
 * 取引前の確認の版を一つ足す。依頼、結果、訂正、取り消しを、どれも次の版で表すので、前の結果は履歴に残る。同じ冪等キーの再送は
 * 保存済みの版を返し、内容が違えば断る。相手が記録されていることは最初の版だけで確かめる。同じ相手の、結果の付いていない依頼は
 * 一つだけにする。二つあると、同じ確認を二度行ってしまうため。
 */
export class RecordScreening {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new ScreeningChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      subject: props.subject,
      status: props.status,
      result: props.result,
      checked_on: props.checked_on,
      valid_until: props.valid_until,
      method: props.method,
      note: props.note,
      reason: props.reason,
    })

    const loaded = await this.deps.screeningRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.version.equals(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const screening = loaded.latest
      ? loaded.latest.change(command, props.today)
      : ScreeningEntity.open(command, props.today)

    if (screening instanceof ApplicationError) {
      return screening
    }

    if (!loaded.latest && !props.isSubjectKnown) {
      return new NotFoundError("screening_subject_not_found")
    }

    if (
      !loaded.latest &&
      props.status === "requested" &&
      (await this.deps.screeningRepository.hasPending(command))
    ) {
      return new ConflictError("screening_request_pending")
    }

    return this.deps.screeningRepository.save(screening, props.key)
  }
}
