import {
  shareholderLinkCommandSchema,
  type ShareholderLinkCommand,
} from "@open-base/core/governance/shareholder/domain/shareholder-command"
import { ShareholderLinkEntity } from "@open-base/core/governance/shareholder/domain/entities/shareholder-link.entity"
import type { ShareholderRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder.repository"
import type { ShareholderLinkRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder-link.repository"

type Context = Readonly<{
  shareholders: Pick<ShareholderRepository, "readLatest">
  links: Pick<ShareholderLinkRepository, "load" | "save">
}>

/** 結び付ける相手。 */
export type ShareholderSubject = NonNullable<ShareholderLinkCommand["subject"]>

/** 合成側が社外の人物と組織の公開操作から用意する。 */
export type ShareholderLinkPreparation = Readonly<{
  /** 要求が人の本人から来たか。 */
  decidedByHuman: boolean
  /** 相手が記録されているかを確かめ、保存と同じバッチに並べる文を返す。 */
  checkSubject: (
    subject: ShareholderSubject,
  ) => Promise<"person_not_found" | "organization_not_found" | readonly D1PreparedStatement[]>
}>

/**
 * 名簿の記載と社外の人物か組織との結び付けの版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否
 * する。人の本人だけが記録でき、相手が記録されていることを保存と同じバッチで確かめる。記載の値は変えない。
 */
export async function saveShareholderLink(
  c: Context,
  input: ShareholderLinkCommand,
  key: string,
  preparation: ShareholderLinkPreparation,
) {
  const command = shareholderLinkCommandSchema.parse(input)
  const { replay, latest } = await c.links.load(command.shareholder_id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.shareholder_id, revision: replay.revision }
      : "idempotency_key_reused"
  if (!(await c.shareholders.readLatest(command.shareholder_id))) return "shareholder_not_found"
  const link = ShareholderLinkEntity.change(latest, command, {
    decidedByHuman: preparation.decidedByHuman,
  })
  if (typeof link === "string") return link
  const references = command.subject === null ? [] : await preparation.checkSubject(command.subject)
  if (typeof references === "string") return references
  return c.links.save(link, key, references)
}
