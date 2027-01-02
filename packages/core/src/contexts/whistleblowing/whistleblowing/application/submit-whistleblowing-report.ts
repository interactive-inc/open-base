import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { omitKeys } from "@open-base/core/lib/utils"
import type { WhistleblowingReportRepository } from "@open-base/core/whistleblowing/whistleblowing/infrastructure/repositories/whistleblowing-report.repository"
import type { JsonSealer } from "@open-base/core/lib/crypto/json-sealer"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { WhistleblowingReportEntity } from "@open-base/core/whistleblowing/whistleblowing/domain/entities/whistleblowing-report.entity"
import { WhistleblowingSubmissionValue } from "@open-base/core/whistleblowing/whistleblowing/domain/values/whistleblowing-submission.value"
import { FollowUpCodeValue } from "@open-base/core/whistleblowing/whistleblowing/domain/values/follow-up-code.value"

type Deps = Readonly<{
  sealer: JsonSealer
  reportsRepository: WhistleblowingReportRepository
}>

type WhistleblowingReceipt = Readonly<{
  received_on: string
  /** 確認の番号。応答が届かなかったときのために、冪等キーの期限までは同じキーの再送にも同じ番号を返す。 */
  follow_up_code: string
  replayed: boolean
}>

type Props = Readonly<{
  kind:
    | "other"
    | "public_interest"
    | "power_harassment"
    | "sexual_harassment"
    | "maternity_harassment"
    | "customer_harassment"
  identity: { type: "anonymous" } | { type: "named"; name: string; contact: string }
  relationship:
    | "other"
    | "employee"
    | "former_employee"
    | "officer"
    | "freelancer"
    | "former_freelancer"
    | null
  subject: string
  body: string
  personnel_action_ids: string[]
  sensitive_information_consent: boolean
  key: string
  /** 会社の今日。受け付けた日として残す。 */
  today: string
}>

/**
 * 通報と相談を受け付ける。送った人のアカウント、主体、セッション、IPアドレスは受け取らず残さない。確認の番号を作って
 * ハッシュを残し、番号は冪等キーから作った鍵で暗号化して冪等キーの期限まで残す。同じ冪等キーの再送は同じ番号と
 * 受け付けた日を返し、内容が違えば拒否する。中身は暗号化して残し、暗号化できなければ受け付けずに
 * `whistleblowing_content_unavailable` を返す。
 */
export class SubmitWhistleblowingReport {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<WhistleblowingReceipt | ApplicationError> {
    const command = omitKeys(props, ["key", "today"])
    const report = WhistleblowingReportEntity.receive(new WhistleblowingSubmissionValue(command))
    const keySha256 = await FollowUpCodeValue.sha256Hex(`submission:${props.key}`)

    // 中身のハッシュに冪等キーを混ぜ、表を読めても中身を推し当てて確かめられないようにする。
    const digest = await FollowUpCodeValue.sha256Hex(
      JSON.stringify({
        key: props.key,
        submission: command,
      }),
    )

    const replayed = async () => {
      const replay = await this.deps.reportsRepository.findReplay(keySha256, props.today)

      if (!replay) {
        return null
      }

      if (
        replay.target !== "submission" ||
        replay.digest !== digest ||
        replay.sealedCode === null
      ) {
        return new ConflictError("idempotency_key_reused")
      }

      const sealed = await FollowUpCodeValue.unseal(replay.sealedCode, props.key)

      if (!sealed) {
        return new ConflictError("idempotency_key_reused")
      }

      return { received_on: replay.receivedOn, follow_up_code: sealed.display(), replayed: true }
    }

    const prior = await replayed()

    if (prior) {
      return prior
    }

    const code = FollowUpCodeValue.generate((length) =>
      crypto.getRandomValues(new Uint8Array(length)),
    )

    const id = this.c.var.uuid()

    const result = await this.deps.reportsRepository.submit(
      {
        id,
        report,
        receivedOn: props.today,
        codeSha256: await code.digest(),
        sealedCode: await code.seal(props.key),
        keySha256,
        digest,
        expiresOn: WhistleblowingReportEntity.keyExpiresOn(props.today),
      },
      this.deps.sealer,
    )

    if (result instanceof ApplicationError && result.code === "idempotency_conflict") {
      return (await replayed()) ?? new ConflictError("idempotency_key_reused")
    }

    if (result instanceof ApplicationError) {
      return result
    }

    return {
      received_on: props.today,
      follow_up_code: code.display(),
      replayed: false,
    }
  }
}
