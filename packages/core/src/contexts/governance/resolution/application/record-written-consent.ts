import {
  writtenConsentCommandSchema,
  type WrittenConsentCommand,
} from "@open-base/core/governance/resolution/domain/resolution-command"
import { WrittenConsentEntity } from "@open-base/core/governance/resolution/domain/entities/written-consent.entity"
import type { WrittenConsentRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/written-consent.repository"
import type { WrittenResolutionRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/written-resolution.repository"

type Context = Readonly<{
  consents: Pick<WrittenConsentRepository, "load" | "save" | "readFor">
  proposals: Pick<WrittenResolutionRepository, "readLatest">
}>

/** 合成側が用意する、今の時刻、届いた日時を会社の暦日に直す関数、要求の主体。 */
export type WrittenConsentPreparation = Readonly<{
  now: Date
  dateOf: (instant: string) => string
  decidedByHuman: boolean
}>

/**
 * 決議の省略への意思表示を一件記録する。同じ冪等キーの再送は記録済みの意思表示を返し、内容が違えば拒否する。同じ識別子の
 * 記録は足さない。提案の最新の版と記録済みの意思表示を読み、対象者の同意か監査役の異議を一人に一つだけ残す。記録は人の
 * 本人に限る。一人一つと、全員の同意がそろった後に足さないことは、triggerも保存の時に確かめる。
 */
export async function recordWrittenConsent(
  c: Context,
  input: WrittenConsentCommand,
  key: string,
  preparation: WrittenConsentPreparation,
) {
  const command = writtenConsentCommandSchema.parse(input)
  const { replay, existing } = await c.consents.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  if (existing) return "resolution_consent_exists"
  const [proposal, consents] = await Promise.all([
    c.proposals.readLatest(command.written_resolution_id),
    c.consents.readFor(command.written_resolution_id),
  ])
  const consent = WrittenConsentEntity.record(command, { ...preparation, proposal, consents })
  if (typeof consent === "string") return consent
  return c.consents.save(consent, key)
}
