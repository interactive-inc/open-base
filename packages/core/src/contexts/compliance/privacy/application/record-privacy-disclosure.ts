import {
  privacyDisclosureCommandSchema,
  type PrivacyDisclosureCommand,
  type PrivacyDisclosureReference,
  type PrivacyDisclosureSource,
  type PrivacyRequester,
} from "@open-base/core/compliance/privacy/domain/privacy-command"
import { PrivacyActionEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-action.entity"
import { checkPrivacyAction } from "@open-base/core/compliance/privacy/domain/policies/privacy-action.policy"
import { isIdentityVerified } from "@open-base/core/compliance/privacy/domain/policies/is-identity-verified.policy"
import type { PrivacyRequestRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-request.repository"
import type { PrivacyActionRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-action.repository"

type Context = Readonly<{
  requests: Pick<PrivacyRequestRepository, "readState" | "requireRevision">
  actions: Pick<PrivacyActionRepository, "load" | "save">
}>

export type PrivacyExportFailure = "privacy_requester_not_linked" | "privacy_disclosure_too_large"

/** 書き出した結果。参照は記録に残し、中身は応答で一度だけ返す。 */
export type PrivacyExport = Readonly<{ reference: PrivacyDisclosureReference; exported: unknown }>

/** 合成側が書き出す元の業務の公開操作から用意する。 */
export type PrivacyDisclosurePreparation = Readonly<{
  /** 請求者の記録を書き出し、書き出した識別子と版を返す。書き出しは返す前に監査に残す。 */
  exportSource: (
    source: PrivacyDisclosureSource,
    requester: PrivacyRequester,
  ) => Promise<PrivacyExport | PrivacyExportFailure>
}>

/**
 * 開示の請求に応じて請求者の記録を書き出し、書き出した記録の識別子と版だけを対応の記録に残す。同じ冪等キーの再送は
 * 記録済みの参照を返し、書き出し直さない。本人確認を済ませた終えていない開示の請求に限り、書き出しの前に確かめる。
 */
export async function recordPrivacyDisclosure(
  c: Context,
  input: PrivacyDisclosureCommand,
  key: string,
  preparation: PrivacyDisclosurePreparation,
) {
  const command = privacyDisclosureCommandSchema.parse(input)
  const { replay, existing } = await c.actions.load(command.id, key)
  if (replay) {
    const action = replay.snapshot.action
    return replay.snapshot.request_id === command.request_id &&
      action.kind === "disclosure" &&
      JSON.stringify(action.references.map((reference) => reference.source)) ===
        JSON.stringify(command.sources)
      ? { id: command.id, revision: replay.revision, references: action.references, exported: null }
      : "idempotency_key_reused"
  }
  if (existing) return "privacy_action_exists"
  const state = await c.requests.readState(command.request_id)
  if (!state) return "privacy_request_not_found"
  const context = {
    kind: state.request.kind,
    status: state.request.status,
    verified: isIdentityVerified(state.verification, state.request.agent !== null),
  }
  const failure = checkPrivacyAction(context, { kind: "disclosure", sources: command.sources })
  if (failure) return failure
  const exports: PrivacyExport[] = []
  for (const source of command.sources) {
    const exported = await preparation.exportSource(source, state.request.requester)
    if (typeof exported === "string") return exported
    exports.push(exported)
  }
  const references = exports.map((item) => item.reference)
  const action = PrivacyActionEntity.record(
    {
      id: command.id,
      expected_revision: 0,
      request_id: command.request_id,
      action: { kind: "disclosure", references },
    },
    context,
  )
  if (typeof action === "string") return action
  const saved = await c.actions.save(action, key, [
    c.requests.requireRevision(command.request_id, state.revision),
  ])
  if (typeof saved === "string") return saved
  return {
    ...saved,
    references,
    exported: Object.fromEntries(exports.map((item) => [item.reference.source, item.exported])),
  }
}
