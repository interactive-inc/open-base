import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { ResolutionArticlesEntity } from "@open-base/core/governance/resolution/domain/entities/resolution-articles.entity"
import type { ResolutionOfficerAdapter } from "@open-base/core/governance/resolution/infrastructure/adapters/resolution-officer.adapter"
import type { WrittenResolutionRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/written-resolution.repository"
import type { WrittenConsentRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/written-consent.repository"
import type { ResolutionArticlesRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/resolution-articles.repository"
import { sameJson } from "@open-base/core/lib/utils"
import { WrittenResolutionValue } from "@open-base/core/governance/resolution/domain/values/written-resolution.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { WrittenResolutionEntity } from "@open-base/core/governance/resolution/domain/entities/written-resolution.entity"
import { FrozenReferencesValue } from "@open-base/core/governance/resolution/domain/values/frozen-references.value"

type Deps = Readonly<{
  officerAdapter: ResolutionOfficerAdapter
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
  /** 指した株主ごとの、提案した日に有効な記載の版。記載の無い株主は含めない。 */
  shareholderRevisions: ReadonlyMap<string, number>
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
    const command = new WrittenResolutionValue({
      id: props.id,
      expected_revision: props.expected_revision,
      body: props.body,
      proposed_on: props.proposed_on,
      proposer: props.proposer,
      subject: props.subject,
      content: props.content,
      targets: props.targets,
      auditors: props.auditors,
      status: props.status,
      reason: props.reason,
    })

    const loaded = await this.deps.proposalsRepository.load(props.id, props.key)

    if (loaded.replay) {
      return sameJson(loaded.replay.version, command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const results = await Promise.all([
      loaded.latest ? this.deps.consentsRepository.readFor(props.id) : [],
      props.body === "board" ? this.deps.articlesRepository.readAll() : [],
    ])

    const officers = await this.deps.officerAdapter.freeze(command.references, props.proposed_on)

    if (officers instanceof ApplicationError) {
      return officers
    }

    const shareholders = command.references.freezeShareholders(props.shareholderRevisions)

    if (shareholders instanceof ApplicationError) {
      return shareholders
    }

    const context = {
      today: props.today,
      frozen: new FrozenReferencesValue({ officers, shareholders }),
      articles: ResolutionArticlesEntity.selectEffective(results[1], props.proposed_on),
    }

    const proposal = loaded.latest
      ? loaded.latest.change(command, { ...context, consents: results[0] })
      : WrittenResolutionEntity.open(command, context)

    if (proposal instanceof ApplicationError) {
      return proposal
    }

    return this.deps.proposalsRepository.save(proposal, props.key)
  }
}
