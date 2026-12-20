import { expect, test } from "vitest"
import { WhistleblowingEntryEntity } from "@open-base/core/compliance/whistleblowing/domain/entities/whistleblowing-entry.entity"
import {
  entryOf,
  today,
} from "@open-base/core/compliance/whistleblowing/domain/whistleblowing.test-support"

const plain = { today, corrected: null, alreadyCorrected: false }

test("記録は今日までに行ったことだけを追記する", () => {
  expect(WhistleblowingEntryEntity.append(entryOf(), plain)).toBeInstanceOf(
    WhistleblowingEntryEntity,
  )
  expect(WhistleblowingEntryEntity.append(entryOf({ occurred_on: "2027-04-11" }), plain)).toBe(
    "whistleblowing_entry_in_future",
  )
})

test("訂正は同じ通報の同じ種類の記録を一度だけ指す", () => {
  const original = entryOf()
  const correction = entryOf({ corrects_id: original.id })
  expect(
    WhistleblowingEntryEntity.append(correction, { ...plain, corrected: original }),
  ).toBeInstanceOf(WhistleblowingEntryEntity)
  expect(WhistleblowingEntryEntity.append(correction, { ...plain, corrected: undefined })).toBe(
    "whistleblowing_correction_not_found",
  )
  expect(
    WhistleblowingEntryEntity.append(correction, {
      ...plain,
      corrected: { ...original, report_id: crypto.randomUUID() },
    }),
  ).toBe("whistleblowing_correction_not_found")
  expect(
    WhistleblowingEntryEntity.append(correction, {
      ...plain,
      corrected: { ...original, kind: "reporter_notice" },
    }),
  ).toBe("whistleblowing_correction_kind_mismatch")
  expect(
    WhistleblowingEntryEntity.append(correction, {
      ...plain,
      corrected: original,
      alreadyCorrected: true,
    }),
  ).toBe("whistleblowing_already_corrected")
})
