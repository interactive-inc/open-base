import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { PrivacyNoticeRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-notice.repository"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { PrivacyNoticeEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-notice.entity"

type Deps = Readonly<{
  noticesRepository: PrivacyNoticeRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  title: string
  body: string
  published_on: string | null
  reason: string
  key: string
  today: string
}>

/** 公表事項の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。 */
export class RecordPrivacyNotice {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.noticesRepository.load(props.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest
    if (replay)
      return sameJson(replay.snapshot, omitKeys(props, ["key", "today"]))
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    const notice = PrivacyNoticeEntity.change(
      latest,
      omitKeys(props, ["key", "today"]),
      props.today,
    )
    if (notice instanceof ApplicationError) return notice
    return this.deps.noticesRepository.save(notice, props.key)
  }
}
