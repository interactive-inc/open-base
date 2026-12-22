import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { ShareholderRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder.repository"
import type { ShareholderLinkRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder-link.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { IsKnownOrganization } from "@open-base/core/external/organization/interface/queries/read-known-organization"
import type { IsKnownPerson } from "@open-base/core/external/person/interface/queries/read-known-person"
import { ShareholderLinkEntity } from "@open-base/core/governance/shareholder/domain/entities/shareholder-link.entity"

type Deps = Readonly<{
  shareholdersRepository: ShareholderRepository
  linksRepository: ShareholderLinkRepository
  isKnownPerson: IsKnownPerson
  isKnownOrganization: IsKnownOrganization
}>

type Props = Readonly<{
  shareholder_id: string
  expected_revision: number
  subject:
    | { type: "person"; person_id: string }
    | { type: "organization"; organization_id: string }
    | null
  evidence: "other" | "document" | "call" | "meeting" | "corporate_number" | "self_declared"
  evidence_note: string
  reason: string
  key: string
  /** 要求が人の本人から来たか。 */
  decidedByHuman: boolean
}>

/**
 * 名簿の記載と社外の人物か組織との結び付けの版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否
 * する。人の本人だけが記録でき、相手が記録されていることを保存の前に確かめる。記載の値は変えない。
 */
export class RecordShareholderLink {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = omitKeys(props, ["key", "decidedByHuman"])
    const loaded = await this.deps.linksRepository.load(props.shareholder_id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest

    if (replay) {
      return sameJson(replay.snapshot, command)
        ? { id: props.shareholder_id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if (!(await this.deps.shareholdersRepository.readLatest(props.shareholder_id))) {
      return new NotFoundError("shareholder_not_found")
    }

    const link = ShareholderLinkEntity.change(latest, command, {
      decidedByHuman: props.decidedByHuman,
    })

    if (link instanceof ApplicationError) {
      return link
    }

    if (
      link.subject?.type === "person" &&
      !(await this.deps.isKnownPerson.execute({ id: link.subject.person_id }))
    ) {
      return new NotFoundError("person_not_found")
    }

    if (
      link.subject?.type === "organization" &&
      !(await this.deps.isKnownOrganization.execute({ id: link.subject.organization_id }))
    ) {
      return new NotFoundError("organization_not_found")
    }

    return this.deps.linksRepository.save(link, props.key)
  }
}
