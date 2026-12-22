import { ConflictError, ForbiddenError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { WhistleblowingNoticeEntity } from "@open-base/core/compliance/whistleblowing/domain/entities/whistleblowing-notice.entity"
import {
  noticeOf,
  today,
  failureOf,
} from "@open-base/core/compliance/whistleblowing/test/whistleblowing.test-support"

const human = { today, decidedByHuman: true }

test("周知の記録は人の本人が今日までの周知を記録し、取り消した記録には版を足さない", () => {
  const notice = noticeOf()
  expect(WhistleblowingNoticeEntity.change(null, notice, human)).toBeInstanceOf(
    WhistleblowingNoticeEntity,
  )
  expect(
    failureOf(WhistleblowingNoticeEntity.change(null, notice, { ...human, decidedByHuman: false })),
  ).toEqual([ForbiddenError, "whistleblowing_notice_human_required"])
  expect(
    failureOf(
      WhistleblowingNoticeEntity.change(null, noticeOf({ informed_on: "2027-04-11" }), human),
    ),
  ).toEqual([ConflictError, "whistleblowing_notice_in_future"])
  expect(
    failureOf(WhistleblowingNoticeEntity.change(null, noticeOf({ status: "voided" }), human)),
  ).toEqual([ConflictError, "whistleblowing_notice_status_invalid"])
  const voided = noticeOf({ expected_revision: 1, status: "voided", reason: "Posted by mistake." })
  expect(WhistleblowingNoticeEntity.change(notice, voided, human)).toBeInstanceOf(
    WhistleblowingNoticeEntity,
  )
  expect(
    failureOf(
      WhistleblowingNoticeEntity.change(voided, { ...voided, expected_revision: 2 }, human),
    ),
  ).toEqual([ConflictError, "whistleblowing_notice_status_invalid"])
})
