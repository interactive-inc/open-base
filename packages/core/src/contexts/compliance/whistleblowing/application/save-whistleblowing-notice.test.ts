import { expect, test } from "vitest"
import { saveWhistleblowingNotice } from "@open-base/core/compliance/whistleblowing/application/save-whistleblowing-notice"
import { guardOf } from "@open-base/core/compliance/whistleblowing/application/application.test-support"
import type { WhistleblowingNoticeEntity } from "@open-base/core/compliance/whistleblowing/domain/entities/whistleblowing-notice.entity"
import type { WhistleblowingNotice } from "@open-base/core/compliance/whistleblowing/domain/whistleblowing-command"
import {
  noticeOf,
  today,
} from "@open-base/core/compliance/whistleblowing/domain/whistleblowing.test-support"

function fake(current: WhistleblowingNotice | null = null) {
  const saved: Array<readonly D1PreparedStatement[]> = []
  const notices = {
    load: async () => ({
      replay: null,
      current: current ? { notice: current, revision: current.expected_revision + 1 } : null,
    }),
    requireRevision: (id: string, revision: number) => guardOf(`${id}:${revision}`),
    save: async (
      notice: WhistleblowingNoticeEntity,
      _key: string,
      references: readonly D1PreparedStatement[],
    ) => {
      saved.push(references)
      return { id: notice.snapshot.id, revision: notice.snapshot.expected_revision + 1 }
    },
  }
  return { context: { notices }, saved }
}

test("周知の記録は読んだ版を同じバッチで確かめて版を足し、古い版は拒否する", async () => {
  const notice = noticeOf()
  const { context, saved } = fake()
  expect(
    await saveWhistleblowingNotice(context, notice, "key", { today, decidedByHuman: true }),
  ).toEqual({ id: notice.id, revision: 1 })
  expect(saved).toEqual([[guardOf(`${notice.id}:0`)]])
  expect(
    await saveWhistleblowingNotice(fake(notice).context, notice, "key", {
      today,
      decidedByHuman: true,
    }),
  ).toBe("catalog_write_conflict")
})
