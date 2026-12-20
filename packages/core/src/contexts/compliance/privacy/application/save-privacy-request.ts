import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import {
  privacyRequestCommandSchema,
  type PrivacyRequestCommand,
  type PrivacyRequester,
} from "@open-base/core/compliance/privacy/domain/privacy-command"
import {
  isNonCompliance,
  PrivacyRequestEntity,
} from "@open-base/core/compliance/privacy/domain/entities/privacy-request.entity"
import { isIdentityVerified } from "@open-base/core/compliance/privacy/domain/policies/is-identity-verified.policy"
import type { PrivacyRequestRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-request.repository"

type Context = Readonly<{ requests: Pick<PrivacyRequestRepository, "load" | "save"> }>

export type PrivacyRequesterFailure = "person_not_found" | "employee_not_found"

/** 合成側が人物とCompanyの名簿、Systemの承認、要求の主体から用意する。 */
export type PrivacyRequestPreparation = Readonly<{
  now: Date
  /** 要求が人の本人から来たか。人の代理のAI、自律のAI、他のサービスは false。 */
  decidedByHuman: boolean
  /** 請求者が台帳にいることを確かめ、保存と同じバッチで同じ条件を確かめる文を返す。台帳にいない人は確かめない。 */
  checkRequester: (
    requester: PrivacyRequester,
  ) => Promise<readonly D1PreparedStatement[] | PrivacyRequesterFailure>
  /** 申請番号の承認を、案を書いた版を記録した人とその時刻で確かめる。 */
  authorize: (
    number: number,
    author: string,
    submittedAt: string,
  ) => Promise<{ approval: ApprovedSubmission; guard: D1PreparedStatement }>
}>

/**
 * 個人情報の請求の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。最初の版では台帳の
 * 請求者を確かめる。応じない部分を含めて終える版は、案を書いた直前の版をその版を記録した人が申請し、本人とも代理とも
 * 異なる人が承認したことを合成側で確かめ、同じバッチで照合する。対応済みと一部の対応は本人確認を済ませてから記録する。
 */
export async function savePrivacyRequest(
  c: Context,
  input: PrivacyRequestCommand,
  key: string,
  preparation: PrivacyRequestPreparation,
) {
  const command = privacyRequestCommandSchema.parse(input)
  const { replay, state } = await c.requests.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  const latest = state?.request ?? null
  const applicationNumber = command.response?.application_number ?? null
  const authorization =
    state && latest?.proposal && isNonCompliance(command.status) && applicationNumber !== null
      ? await preparation.authorize(applicationNumber, state.actorAccountId, state.recordedAt)
      : null
  const request = PrivacyRequestEntity.change(latest, command, {
    now: preparation.now,
    decidedByHuman: preparation.decidedByHuman,
    verified: state ? isIdentityVerified(state.verification, state.request.agent !== null) : false,
    approval: authorization?.approval ?? null,
  })
  if (typeof request === "string") return request
  const references: D1PreparedStatement[] = authorization ? [authorization.guard] : []
  if (!latest) {
    const requester = await preparation.checkRequester(command.requester)
    if (typeof requester === "string") return requester
    references.push(...requester)
  }
  return c.requests.save(request, key, references)
}
