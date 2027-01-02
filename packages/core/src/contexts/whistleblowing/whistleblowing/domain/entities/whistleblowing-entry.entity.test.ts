import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { WhistleblowingEntryEntity } from "@open-base/core/whistleblowing/whistleblowing/domain/entities/whistleblowing-entry.entity"
import {
  entryOf,
  today,
  failureOf,
  savedEntryOf,
} from "@open-base/core/whistleblowing/whistleblowing/test/whistleblowing.test-support"

const plain = { today, corrected: null, alreadyCorrected: false }

test("記録は今日までに行ったことだけを追記する", () => {
  expect(WhistleblowingEntryEntity.append(entryOf(), plain)).toBeInstanceOf(
    WhistleblowingEntryEntity,
  )
  expect(
    failureOf(WhistleblowingEntryEntity.append(entryOf({ occurred_on: "2027-04-11" }), plain)),
  ).toEqual([ConflictError, "whistleblowing_entry_in_future"])
})

test("訂正は同じ通報の同じ種類の記録を一度だけ指す", () => {
  const original = entryOf()
  const correction = entryOf({ corrects_id: original.id })
  expect(
    WhistleblowingEntryEntity.append(correction, { ...plain, corrected: savedEntryOf(original) }),
  ).toBeInstanceOf(WhistleblowingEntryEntity)
  expect(
    failureOf(WhistleblowingEntryEntity.append(correction, { ...plain, corrected: undefined })),
  ).toEqual([NotFoundError, "whistleblowing_correction_not_found"])
  expect(
    failureOf(
      WhistleblowingEntryEntity.append(correction, {
        ...plain,
        corrected: savedEntryOf({ ...original, report_id: crypto.randomUUID() }),
      }),
    ),
  ).toEqual([NotFoundError, "whistleblowing_correction_not_found"])
  expect(
    failureOf(
      WhistleblowingEntryEntity.append(correction, {
        ...plain,
        corrected: savedEntryOf({ ...original, kind: "reporter_notice" }),
      }),
    ),
  ).toEqual([ConflictError, "whistleblowing_correction_kind_mismatch"])
  expect(
    failureOf(
      WhistleblowingEntryEntity.append(correction, {
        ...plain,
        corrected: savedEntryOf(original),
        alreadyCorrected: true,
      }),
    ),
  ).toEqual([ConflictError, "whistleblowing_already_corrected"])
})
