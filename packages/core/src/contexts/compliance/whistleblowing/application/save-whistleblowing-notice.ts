import {
  whistleblowingNoticeSchema,
  type WhistleblowingNotice,
} from "@open-base/core/compliance/whistleblowing/domain/whistleblowing-command"
import { WhistleblowingNoticeEntity } from "@open-base/core/compliance/whistleblowing/domain/entities/whistleblowing-notice.entity"
import type { WhistleblowingNoticeRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-notice.repository"

type Context = Readonly<{
  notices: Pick<WhistleblowingNoticeRepository, "load" | "requireRevision" | "save">
}>

/**
 * 周知の記録の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。読んだ版が保存の時にも
 * 最新であることを同じバッチで確かめる。
 */
export async function saveWhistleblowingNotice(
  c: Context,
  input: WhistleblowingNotice,
  key: string,
  context: Readonly<{ today: string; decidedByHuman: boolean }>,
) {
  const command = whistleblowingNoticeSchema.parse(input)
  const { replay, current } = await c.notices.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  if ((current?.revision ?? 0) !== command.expected_revision) return "catalog_write_conflict"
  const notice = WhistleblowingNoticeEntity.change(current?.notice ?? null, command, context)
  if (typeof notice === "string") return notice
  return c.notices.save(notice, key, [
    c.notices.requireRevision(command.id, current?.revision ?? 0),
  ])
}
