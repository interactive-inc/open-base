import {
  privacyProvisionCommandSchema,
  type PrivacyProvisionCommand,
} from "@open-base/core/compliance/privacy/domain/privacy-command"
import { PrivacyProvisionEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-provision.entity"
import type { PrivacyProvisionRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-provision.repository"

type Context = Readonly<{ provisions: Pick<PrivacyProvisionRepository, "load" | "save"> }>

/** 合成側が人物、組織、Companyの名簿の公開操作と会社の日付から用意する。 */
export type PrivacyProvisionPreparation = Readonly<{
  today: string
  /**
   * 相手と本人のうち台帳を指すものが記録されていることを確かめ、保存と同じバッチで同じ条件を確かめる文を返す。
   */
  checkReferences: (
    command: PrivacyProvisionCommand,
  ) => Promise<
    | readonly D1PreparedStatement[]
    | "person_not_found"
    | "organization_not_found"
    | "employee_not_found"
  >
}>

/**
 * 第三者提供か受領の記録の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。保存の期限は
 * 版ごとに計算して残す。
 */
export async function savePrivacyProvision(
  c: Context,
  input: PrivacyProvisionCommand,
  key: string,
  preparation: PrivacyProvisionPreparation,
) {
  const command = privacyProvisionCommandSchema.parse(input)
  const { replay, latest } = await c.provisions.load(command.id, key)
  if (replay) {
    const { retain_until: _, ...snapshot } = replay.snapshot
    return JSON.stringify(snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision, retain_until: replay.snapshot.retain_until }
      : "idempotency_key_reused"
  }
  const provision = PrivacyProvisionEntity.change(latest, command, preparation.today)
  if (typeof provision === "string") return provision
  const references = await preparation.checkReferences(command)
  if (typeof references === "string") return references
  const saved = await c.provisions.save(provision, key, references)
  if (typeof saved === "string") return saved
  return { ...saved, retain_until: provision.snapshot.retain_until }
}
