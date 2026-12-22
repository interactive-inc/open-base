import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { ShareholderRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder.repository"
import type { ShareholderLinkRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder-link.repository"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { ShareholderLinkEntity } from "@open-base/core/governance/shareholder/domain/entities/shareholder-link.entity"

type Deps = Readonly<{
  shareholdersRepository: ShareholderRepository
  linksRepository: ShareholderLinkRepository
}> &
  ShareholderLinkReferences<WriteEffect>

/** 結び付ける相手。 */
export type ShareholderSubject = NonNullable<Props["subject"]>

/** 合成側が社外の人物と組織の公開操作から用意する。 */
export type ShareholderLinkReferences<Effect extends object> = Readonly<{
  /** 要求が人の本人から来たか。 */
  decidedByHuman: boolean
  /** 相手が記録されているかを確かめ、保存と同じバッチに並べる文を返す。 */
  checkSubject: (subject: ShareholderSubject) => Promise<NotFoundError | readonly Effect[]>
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
}>

/**
 * 名簿の記載と社外の人物か組織との結び付けの版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否
 * する。人の本人だけが記録でき、相手が記録されていることを保存と同じバッチで確かめる。記載の値は変えない。
 */
export class RecordShareholderLink {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.linksRepository.load(props.shareholder_id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest
    if (replay)
      return sameJson(replay.snapshot, omitKeys(props, ["key"]))
        ? { id: props.shareholder_id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    if (!(await this.deps.shareholdersRepository.readLatest(props.shareholder_id)))
      return new NotFoundError("shareholder_not_found")
    const link = ShareholderLinkEntity.change(latest, omitKeys(props, ["key"]), {
      decidedByHuman: this.deps.decidedByHuman,
    })
    if (link instanceof ApplicationError) return link
    const references = props.subject === null ? [] : await this.deps.checkSubject(props.subject)
    if (references instanceof ApplicationError) return references
    return this.deps.linksRepository.save(link, props.key, references)
  }
}
