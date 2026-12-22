import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { WhistleblowingNoticeRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-notice.repository"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { WhistleblowingNoticeEntity } from "@open-base/core/compliance/whistleblowing/domain/entities/whistleblowing-notice.entity"

type Deps = Readonly<{
  noticesRepository: WhistleblowingNoticeRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  informed_on: string
  method: "other" | "posting" | "email" | "meeting" | "training" | "regulation"
  audience: string
  summary: string
  content:
    | { type: "attachment"; attachment_id: string; sha256: string }
    | { type: "text_hash"; sha256: string }
    | null
  status: "voided" | "recorded"
  reason: string | null
  key: string
  context: Readonly<{ today: string; decidedByHuman: boolean }>
}>

/**
 * 周知の記録の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。読んだ版が保存の時にも
 * 最新であることを同じバッチで確かめる。
 */
export class RecordWhistleblowingNotice {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.noticesRepository.load(props.id, props.key)
    const replay = loaded.replay
    const current = loaded.current
    if (replay)
      return sameJson(replay.snapshot, omitKeys(props, ["key", "context"]))
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    if ((current?.revision ?? 0) !== props.expected_revision)
      return new ConflictError("catalog_write_conflict")
    const notice = WhistleblowingNoticeEntity.change(
      current?.notice ?? null,
      omitKeys(props, ["key", "context"]),
      props.context,
    )
    if (notice instanceof ApplicationError) return notice
    return this.deps.noticesRepository.save(notice, props.key, [
      this.deps.noticesRepository.requireRevision(props.id, current?.revision ?? 0),
    ])
  }
}
