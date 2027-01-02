import { describe, expect, test } from "vitest"
import {
  findTwelveDigits,
  hasTwelveDigits,
  addMonths,
  monthIntervalAt,
  lastDayOfMonth,
  bytesToBase64Url,
  calendarDate,
  chunksOf,
  groupBy,
  hasUniqueKeys,
  isEffectiveAt,
  omitKeys,
  parentMapHasCycle,
  sameJson,
  splitPage,
} from "@open-base/core/lib/utils"

test("候補を正規化し、先頭を採用できなければ次の候補も調べる", () => {
  expect(findTwelveDigits("例 １２３４－５６７８－９０１８")).toBe("123456789018")
  expect(findTwelveDigits("0000 1234 5678 9018", (digits) => digits.startsWith("1234"))).toBe(
    "123456789018",
  )
  expect(findTwelveDigits("1234567890180")).toBeNull()
})

test("自由記述で全角、改行、不可視の区切りも拾い、連続した法人番号や別々の欄を一つの番号にしない", () => {
  expect(hasTwelveDigits("例 １２３４－５６７８－９０１８")).toBe(true)
  expect(hasTwelveDigits("1234\n5678 9018")).toBe(true)
  expect(hasTwelveDigits("1234\u200b56789018")).toBe(true)
  expect(hasTwelveDigits("1234567890180", "１２３４５６７８９０１８０")).toBe(false)
  expect(hasTwelveDigits(null, "1234", "5678", undefined, "9018")).toBe(false)
})

describe("chunksOf", () => {
  test("空、上限の前後、ちょうどの倍数、端数と重複を保ち、入力とは別の配列を返す", () => {
    const values = Object.freeze([1, 2, 1, 4, 5, 6])
    expect([...chunksOf([], 3)]).toEqual([])
    expect([...chunksOf(values, 1)]).toEqual([[1], [2], [1], [4], [5], [6]])
    expect([...chunksOf(values, 3)]).toEqual([
      [1, 2, 1],
      [4, 5, 6],
    ])
    expect([...chunksOf(values, 5)]).toEqual([[1, 2, 1, 4, 5], [6]])
    expect([...chunksOf(values, 6)]).toEqual([values])
    const groups = [...chunksOf(values, 7)]
    expect(groups).toEqual([values])
    expect(groups[0]).not.toBe(values)
  })

  test("最初のまとまりで止めたら次の項目は読まない", () => {
    const values = [1, 2, 3]
    Object.defineProperty(values, 2, {
      get: () => {
        throw new Error("unexpected read")
      },
    })
    for (const group of chunksOf(values, 2)) {
      expect(group).toEqual([1, 2])
      break
    }
  })

  test("進まない件数や整数でない件数で処理を始めない", () => {
    for (const size of [
      0,
      -1,
      0.5,
      1.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.MAX_SAFE_INTEGER + 1,
    ]) {
      expect(() => chunksOf([1], size).next()).toThrow(RangeError)
    }
  })
})

test("キーの重複で止まり、入力の並びとキーの型を保つ", () => {
  const rows = Object.freeze([{ id: 1 }, { id: "1" }, { id: 1 }, { id: 2 }])
  const visited: (number | string)[] = []
  expect(hasUniqueKeys([], (row) => row)).toBe(true)
  expect(hasUniqueKeys(rows.slice(0, 2), (row) => row.id)).toBe(true)
  expect(
    hasUniqueKeys(rows, (row) => {
      visited.push(row.id)
      return row.id
    }),
  ).toBe(false)
  expect(visited).toEqual([1, "1", 1])
  expect(hasUniqueKeys([Number.NaN, Number.NaN], (value) => value)).toBe(false)
})

test("指定のキーだけを除いて、残したキーの順序と値を保つ", () => {
  const retained = Symbol("retained")
  const detail = { id: "item" }
  const record = Object.freeze({ id: 1, derived: 2, detail, version: 3, [retained]: true })
  const result = omitKeys(record, ["derived", "version"])
  expect(Object.keys(result)).toEqual(["id", "detail"])
  expect(result.detail).toBe(detail)
  expect(result[retained]).toBe(true)
  expect(record.derived).toBe(2)
})

test("除外するキーがなくても別のオブジェクトを返す", () => {
  const record = { id: 1 }
  expect(omitKeys(record, [])).not.toBe(record)
})

test("キーごとに、初めて現れた順のキーと元の並びを保ってまとめる", () => {
  const groups = groupBy([3, 1, 4, 1, 6], (value) => value % 2 === 0)
  expect([...groups]).toEqual([
    [false, [3, 1, 1]],
    [true, [4, 6]],
  ])
  expect([...groupBy([], () => "none")]).toEqual([])
})

test("再送の比較は入れ子でもキーの順序を無視し、値と配列の順序を区別する", () => {
  const first = {
    items: [
      { id: 1, amount: 20 },
      { id: 2, amount: 30 },
    ],
    reason: null,
  }
  expect(
    sameJson(first, {
      reason: null,
      items: [
        { amount: 20, id: 1 },
        { amount: 30, id: 2 },
      ],
    }),
  ).toBe(true)
  expect(sameJson(first, { ...first, items: first.items.toReversed() })).toBe(false)
  expect(sameJson(first, { items: first.items })).toBe(false)
  expect(sameJson(first, { ...first, reason: "" })).toBe(false)
  expect(sameJson({ ["__proto__"]: 1 }, {})).toBe(false)
})

describe("parentMapHasCycle", () => {
  test("accepts a tree of any depth", () => {
    const parents = new Map(Array.from({ length: 1000 }, (_, index) => [index + 1, index]))
    expect(parentMapHasCycle(parents)).toBe(false)
  })

  test("finds a self reference and a longer loop", () => {
    expect(parentMapHasCycle(new Map([["a", "a"]]))).toBe(true)
    expect(
      parentMapHasCycle(
        new Map([
          ["a", "b"],
          ["b", "c"],
          ["c", "a"],
          ["d", "a"],
        ]),
      ),
    ).toBe(true)
  })

  test("accepts branches that share an ancestor", () => {
    expect(
      parentMapHasCycle(
        new Map([
          ["b", "a"],
          ["c", "a"],
          ["d", "b"],
          ["e", "b"],
        ]),
      ),
    ).toBe(false)
  })
})

test("同じ時刻でも時間帯ごとの暦日を返す", () => {
  expect(calendarDate("2026-01-31T15:00:00.000Z", "Asia/Tokyo")).toBe("2026-02-01")
  expect(calendarDate("2026-01-31T15:00:00.000Z", "UTC")).toBe("2026-01-31")
})

test("URLで意味を持つ文字と埋め草を含まない文字列にする", () => {
  expect(bytesToBase64Url(new Uint8Array([251, 255, 254, 0]))).toBe("-__-AA")
  expect(bytesToBase64Url(new Uint8Array())).toBe("")
})

test("固定の UTC 差で日付の境界を判定する", () => {
  expect(calendarDate("2026-01-31T14:59:59.999Z", { offsetMinutes: 540 })).toBe("2026-01-31")
  expect(calendarDate("2026-01-31T15:00:00Z", { offsetMinutes: 540 })).toBe("2026-02-01")
  expect(calendarDate("2026-01-01T00:00:00Z", { offsetMinutes: -30 })).toBe("2025-12-31")
  expect(() => calendarDate("2026-01-01T00:00:00Z", { offsetMinutes: 1440 })).toThrow(RangeError)
})

test("開始は含み、終了・取消は含まない", () => {
  expect(isEffectiveAt(5, 5, 15, null)).toBe(true)
  expect(isEffectiveAt(15, 5, 15, null)).toBe(false)
  expect(isEffectiveAt(7, 5, 15, 7)).toBe(false)
  expect(isEffectiveAt(NaN, 5, null, null)).toBe(false)
})

test("先読みした行は次のページに残し、最後のページには起点を返さない", () => {
  const rows = Object.freeze([{ id: 1 }, { id: 2 }, { id: 3 }])
  for (const limit of [1, 2, 3, 4]) {
    const page = splitPage(rows, limit)
    expect(page.items).toEqual(rows.slice(0, limit))
    expect(page.nextAfter).toBe(limit < rows.length ? rows[limit - 1] : null)
    if (limit >= rows.length) {
      expect(page.items).toBe(rows)
    }
  }
  expect(splitPage([], 2)).toEqual({ items: [], nextAfter: null })
  expect(rows).toHaveLength(3)
})

test("ミリ秒の入力でも日付境界は同じで、ゼロや負の時刻も扱える", () => {
  for (const timestamp of [
    -1,
    0,
    Date.parse("2028-02-29T14:59:59.999Z"),
    Date.parse("2028-02-29T15:00:00Z"),
  ]) {
    for (const zone of ["Asia/Tokyo", { offsetMinutes: 540 }, { offsetMinutes: -30 }]) {
      expect(calendarDate(timestamp, zone)).toBe(
        calendarDate(new Date(timestamp).toISOString(), zone),
      )
    }
  }
})

test("月の移動は初日を基準にし、うるう年と 100 年未満の年も扱う", () => {
  expect(lastDayOfMonth("0099-01-01", 1)).toBe("0099-02-28")
  expect(lastDayOfMonth("0000-02-01")).toBe("0000-02-29")
  expect(lastDayOfMonth("1899-12-11", 2)).toBe("1900-02-28")
  expect(addMonths("2000-03-31", -1)).toBe("2000-02-29")
  expect(addMonths("2027-12-30", 2)).toBe("2028-02-29")
  expect(addMonths("2027-12-30", 3)).toBe("2028-03-30")
  expect(addMonths("2026-01-01", 0)).toBe("2026-01-01")
})

test("契約の起算日に合わせ、月末・うるう日と暦の最終月を扱う", () => {
  expect(monthIntervalAt("2024-01-31", "2024-01-30", 1)).toBeNull()
  expect(monthIntervalAt("2024-01-31", "2024-02-28", 1)).toEqual({
    from: "2024-01-31",
    next: "2024-02-29",
  })
  expect(monthIntervalAt("2024-01-31", "2024-02-29", 1)).toEqual({
    from: "2024-02-29",
    next: "2024-03-31",
  })
  expect(monthIntervalAt("2024-01-31", "2024-04-30", 3)).toEqual({
    from: "2024-04-30",
    next: "2024-07-31",
  })
  expect(monthIntervalAt("2024-02-29", "2025-02-28", 12)).toEqual({
    from: "2025-02-28",
    next: "2026-02-28",
  })
  expect(monthIntervalAt("9999-11-01", "9999-12-01", 1)).toEqual({ from: "9999-12-01", next: null })
})
