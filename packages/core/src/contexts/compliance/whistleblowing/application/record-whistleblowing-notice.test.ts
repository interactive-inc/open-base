import { ConflictError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { WhistleblowingNoticeRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-notice.repository"
import { type WhistleblowingNoticeValue } from "@open-base/core/compliance/whistleblowing/domain/values/whistleblowing-notice.value"
import { expect, test } from "vitest"
import { RecordWhistleblowingNotice } from "@open-base/core/compliance/whistleblowing/application/record-whistleblowing-notice"
import type { WhistleblowingNoticeEntity } from "@open-base/core/compliance/whistleblowing/domain/entities/whistleblowing-notice.entity"
import {
  noticeOf,
  today,
  failureOf,
} from "@open-base/core/compliance/whistleblowing/test/whistleblowing.test-support"

function fake(current: Readonly<WhistleblowingNoticeValue> | null = null) {
  const saved: WhistleblowingNoticeEntity[] = []
  const notices = {
    load: async () => ({
      replay: null,
      current: current ? { notice: current, revision: current.expected_revision + 1 } : null,
    }),
    save: async (notice: WhistleblowingNoticeEntity) => {
      saved.push(notice)
      return { id: notice.id, revision: notice.baseRevision + 1 }
    },
  }
  return {
    context: { noticesRepository: repositoryFake(WhistleblowingNoticeRepository, notices) },
    saved,
  }
}

test("周知の記録は読んだ版を渡して版を足し、古い版は拒否する", async () => {
  const notice = noticeOf()
  const { context, saved } = fake()
  expect(
    await new RecordWhistleblowingNotice(unitContext, context).execute({
      ...notice,
      key: "key",
      context: {
        today,
        decidedByHuman: true,
      },
    }),
  ).toEqual({ id: notice.id, revision: 1 })
  expect(saved.map((entity) => entity.baseRevision)).toEqual([0])
  expect(
    failureOf(
      await new RecordWhistleblowingNotice(unitContext, fake(notice).context).execute({
        ...notice,
        key: "key",
        context: {
          today,
          decidedByHuman: true,
        },
      }),
    ),
  ).toEqual([ConflictError, "catalog_write_conflict"])
})
