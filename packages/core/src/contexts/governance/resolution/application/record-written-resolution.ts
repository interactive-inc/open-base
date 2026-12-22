import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { ResolutionArticlesEntity } from "@open-base/core/governance/resolution/domain/entities/resolution-articles.entity"
import type { ResolutionOfficerAdapter } from "@open-base/core/governance/resolution/infrastructure/adapters/resolution-officer.adapter"
import type { WrittenResolutionRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/written-resolution.repository"
import type { WrittenConsentRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/written-consent.repository"
import type { ResolutionArticlesRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/resolution-articles.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { ReadShareholderRevisionsOn } from "@open-base/core/governance/shareholder/interface/queries/read-shareholder-revisions-on"
import { WrittenResolutionEntity } from "@open-base/core/governance/resolution/domain/entities/written-resolution.entity"
import { ResolutionReferencesService } from "@open-base/core/governance/resolution/domain/services/resolution-references.service"

const resolutionReferencesService = new ResolutionReferencesService()

type Deps = Readonly<{
  officerAdapter: ResolutionOfficerAdapter
  readShareholderRevisionsOn: ReadShareholderRevisionsOn
  proposalsRepository: WrittenResolutionRepository
  consentsRepository: WrittenConsentRepository
  articlesRepository: ResolutionArticlesRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  body: "shareholders" | "board"
  proposed_on: string
  proposer:
    | { kind: "director"; officer_id: string }
    | { kind: "shareholder"; shareholder_id: string }
  subject: string
  content: string
  targets: (
    | { id: string; kind: "director"; officer_id: string }
    | { id: string; kind: "shareholder"; shareholder_id: string }
  )[]
  auditors: { id: string; officer_id: string }[]
  status: "withdrawn" | "proposed"
  reason: string
  key: string
  today: string
}>

/**
 * 決議の省略の提案の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。対象者、監査役、提案した
 * 人は提案した日の版を固定し、取締役会の提案は提案した日に有効な定款の定めの版を固定する。意思表示が記録された
 * 提案は取り下げだけを許す。定款の定めと意思表示はtriggerも保存の時に確かめる。
 */
export class RecordWrittenResolution {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = omitKeys(props, ["key", "today"])
    const loaded = await this.deps.proposalsRepository.load(props.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest

    if (replay) {
      return sameJson(WrittenResolutionEntity.commandOf(replay.snapshot), command)
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const results = await Promise.all([
      latest ? this.deps.consentsRepository.readFor(props.id) : [],
      props.body === "board" ? this.deps.articlesRepository.readAll() : [],
    ])

    const consents = results[0]
    const articles = results[1]
    const references = resolutionReferencesService.writtenReferences(command)
    const officers = await this.deps.officerAdapter.freeze(references.officers, props.proposed_on)

    if (officers instanceof ApplicationError) {
      return officers
    }

    const shareholders = resolutionReferencesService.freezeShareholders(
      references.shareholders,
      await this.deps.readShareholderRevisionsOn.execute({
        ids: references.shareholders.map((holder) => holder.shareholder_id),
        on: props.proposed_on,
      }),
    )

    if (shareholders instanceof ApplicationError) {
      return shareholders
    }

    const effective = ResolutionArticlesEntity.selectEffective(articles, props.proposed_on)

    const proposal = WrittenResolutionEntity.change(latest, command, {
      today: props.today,
      frozen: { officers, shareholders },
      articles: effective
        ? {
            revision: effective.revision,
            board_written_resolution: effective.board_written_resolution,
          }
        : null,
      consents,
    })

    if (proposal instanceof ApplicationError) {
      return proposal
    }

    return this.deps.proposalsRepository.save(proposal, props.key)
  }
}
