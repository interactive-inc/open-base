import {
  writtenResolutionCommandSchema,
  type WrittenResolutionCommand,
} from "@open-base/core/governance/resolution/domain/resolution-command"
import {
  WrittenResolutionEntity,
  writtenResolutionCommandOf,
} from "@open-base/core/governance/resolution/domain/entities/written-resolution.entity"
import { articlesOn } from "@open-base/core/governance/resolution/domain/entities/resolution-articles.entity"
import {
  writtenReferences,
  type ResolutionFreeze,
} from "@open-base/core/governance/resolution/domain/resolution-references"
import type { ResolutionArticlesRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/resolution-articles.repository"
import type { WrittenConsentRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/written-consent.repository"
import type { WrittenResolutionRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/written-resolution.repository"

type Context = Readonly<{
  proposals: Pick<WrittenResolutionRepository, "load" | "save">
  consents: Pick<WrittenConsentRepository, "readFor">
  articles: Pick<ResolutionArticlesRepository, "readAll">
}>

export type WrittenResolutionPreparation = Readonly<{ today: string; freeze: ResolutionFreeze }>

/**
 * 決議の省略の提案の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。対象者、監査役、提案した
 * 人は提案した日の版を合成側が固定し、取締役会の提案は提案した日に有効な定款の定めの版を固定する。意思表示が記録された
 * 提案は取り下げだけを許す。定款の定めと意思表示はtriggerも保存の時に確かめる。
 */
export async function saveWrittenResolution(
  c: Context,
  input: WrittenResolutionCommand,
  key: string,
  preparation: WrittenResolutionPreparation,
) {
  const command = writtenResolutionCommandSchema.parse(input)
  const { replay, latest } = await c.proposals.load(command.id, key)
  if (replay)
    return JSON.stringify(writtenResolutionCommandOf(replay.snapshot)) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  const [consents, articles] = await Promise.all([
    latest ? c.consents.readFor(command.id) : [],
    command.body === "board" ? c.articles.readAll() : [],
  ])
  const prepared = await preparation.freeze(writtenReferences(command), command.proposed_on)
  if (typeof prepared === "string") return prepared
  const effective = articlesOn(articles, command.proposed_on)
  const proposal = WrittenResolutionEntity.change(latest, command, {
    today: preparation.today,
    frozen: prepared.frozen,
    articles: effective
      ? {
          revision: effective.revision,
          board_written_resolution: effective.board_written_resolution,
        }
      : null,
    consents,
  })
  if (typeof proposal === "string") return proposal
  return c.proposals.save(proposal, key, prepared.statements)
}
