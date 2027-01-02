import { toBase64 } from "@open-base/core/lib/crypto/to-base64"

/**
 * 入力の順と重複を保ち、指定件数ずつ取り出す。使う分だけをコピーし、途中でやめたら残りを読まない。
 * 件数は呼ぶ側が文の引数や送信量に合わせて決める。
 */
export function* chunksOf<T>(values: readonly T[], size: number): IterableIterator<T[]> {
  if (!Number.isSafeInteger(size) || size < 1) {
    throw new RangeError("Chunk size must be a positive integer")
  }
  for (let start = 0; start < values.length; start += size) {
    yield values.slice(start, start + size)
  }
}

/** 列挙できる自身のプロパティから指定のキーを除いた浅いコピーを返す。元の記録は変えない。 */
export function omitKeys<T extends object, K extends keyof T>(
  value: T,
  keys: readonly K[],
): T extends unknown ? Omit<T, K> : never
export function omitKeys<T extends object, K extends keyof T>(
  value: T,
  keys: readonly K[],
): Omit<T, K> {
  const copy = { ...value }
  for (const key of keys) {
    Reflect.deleteProperty(copy, key)
  }
  return copy
}

/** 再送時に JSON オブジェクトのキー順だけが異なる場合も同一とみなす。配列の順序は保持する。 */
export function sameJson(left: unknown, right: unknown): boolean {
  function ordered(_key: string, value: unknown): unknown {
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
      return value
    }
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, Reflect.get(value, key)]),
    )
  }
  return JSON.stringify(left, ordered) === JSON.stringify(right, ordered)
}

/**
 * 1行余分に取得した結果を表示範囲に絞る。次のページの起点は、先読みした行の直前の行。
 * 表示用に行を加工する前に呼ぶ。最終ページは配列を複製せず読み取り専用で共有する。
 */
export function splitPage<T extends object>(
  rows: readonly T[],
  limit: number,
): { items: readonly T[]; nextAfter: T | null } {
  if (rows.length <= limit) {
    return { items: rows, nextAfter: null }
  }
  return { items: rows.slice(0, limit), nextAfter: rows[limit - 1] ?? null }
}

/** 同じキーが二度出た時点で止める。比較用の配列は作らない。 */
export function hasUniqueKeys<T, K>(values: readonly T[], keyOf: (value: T) => K): boolean {
  const seen = new Set<K>()
  for (const value of values) {
    const key = keyOf(value)
    if (seen.has(key)) {
      return false
    }
    seen.add(key)
  }
  return true
}

/** 元の並びを保って、キーごとにまとめる。 */
export function groupBy<T, K>(values: readonly T[], keyOf: (value: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>()
  for (const value of values) {
    const key = keyOf(value)
    const group = groups.get(key)
    if (group === undefined) {
      groups.set(key, [value])
    } else {
      group.push(value)
    }
  }
  return groups
}

/** 子から親への対応をたどり、どこかで同じ節点に戻るか判定する。 */
export function parentMapHasCycle<TNode>(parents: ReadonlyMap<TNode, TNode>): boolean {
  const acyclic = new Set<TNode>()
  for (const start of parents.keys()) {
    const path = new Set<TNode>()
    let current: TNode | undefined = start
    while (current !== undefined && !acyclic.has(current)) {
      if (path.has(current)) {
        return true
      }
      path.add(current)
      current = parents.get(current)
    }
    for (const node of path) {
      acyclic.add(node)
    }
  }
  return false
}

/** 時刻を、指定した時間帯の暦日（YYYY-MM-DD）に変換する。 */
export function calendarDate(timestamp: string | number, zone: string | { offsetMinutes: number }) {
  if (typeof zone !== "string") {
    if (!Number.isInteger(zone.offsetMinutes) || Math.abs(zone.offsetMinutes) >= 1440) {
      throw new RangeError("Invalid UTC offset")
    }
    const millis = typeof timestamp === "number" ? timestamp : Date.parse(timestamp)
    return new Date(millis + zone.offsetMinutes * 60000).toISOString().slice(0, 10)
  }

  const parts = new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: zone,
  }).formatToParts(new Date(timestamp))
  return ["year", "month", "day"].map((type) => parts.find((p) => p.type === type)?.value).join("-")
}

/** URLへそのまま置けるbase64の文字列にする。末尾の埋め草は付けない。 */
export function bytesToBase64Url(bytes: Uint8Array): string {
  return toBase64(bytes).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/u, "")
}

/** ミリ秒の半開区間で判定する。終了または取消の早い方で効力を失う。 */
export function isEffectiveAt(
  at: number,
  start: number,
  end: number | null,
  revoked: number | null,
) {
  return (
    Number.isFinite(at) &&
    Number.isFinite(start) &&
    at >= start &&
    (end === null || at < end) &&
    (revoked === null || at < revoked)
  )
}

/** 指定した暦月の末日。月の移動はタイムゾーンや西暦 0〜99 年の補正に依存させない。 */
export function lastDayOfMonth(date: string, monthsLater = 0): string {
  const year = Number(date.slice(0, 4))
  const month = Number(date.slice(5, 7))
  const last = new Date(0)
  last.setUTCFullYear(year, month + monthsLater, 0)
  return last.toISOString().slice(0, 10)
}

/** 初日の応当日を返す。その日がない月だけ末日に補正する。入力と結果は YYYY-MM-DD。 */
export function addMonths(date: string, months: number): string {
  const last = lastDayOfMonth(date, months)
  return date.slice(8) > last.slice(8) ? last : `${last.slice(0, 8)}${date.slice(8)}`
}

/** 起点から指定月数ずつ区切り、当日の属する区間の初日と次の初日を返す。応当日の補正は毎回起点から行う。 */
export function monthIntervalAt(anchor: string, day: string, duration: 1 | 3 | 12) {
  if (day < anchor) {
    return null
  }
  const months =
    (Number(day.slice(0, 4)) - Number(anchor.slice(0, 4))) * 12 +
    Number(day.slice(5, 7)) -
    Number(anchor.slice(5, 7))
  const floor = months - (months % duration)
  const start = addMonths(anchor, floor) > day ? floor - duration : floor
  const left = (9999 - Number(anchor.slice(0, 4))) * 12 + 12 - Number(anchor.slice(5, 7))
  return {
    from: addMonths(anchor, start),
    next: start + duration > left ? null : addMonths(anchor, start + duration),
  }
}

/** 全角を含む数字を4桁ずつ3組探す。13桁以上の連続した番号から一部を切り出さない。 */
export function findTwelveDigits(
  text: string,
  accepts?: (digits: string) => boolean,
): string | null {
  const normalized = text
    .replace(/[０-９]/gu, (digit) => String.fromCharCode(digit.charCodeAt(0) - 0xfee0))
    .replace(/[\u2010-\u2015\u2212\uff0d]/gu, "-")
    .replace(/[\u200b-\u200d\ufeff]/gu, "")
  // 4組以上のときは、検査用数字が合わなかった並びの途中からも調べる。
  for (const match of normalized.matchAll(/(?<!\d)(?=(\d{4})[\s-]?(\d{4})[\s-]?(\d{4})(?!\d))/gu)) {
    const digits = match.slice(1).join("")
    if (!accepts || accepts(digits)) {
      return digits
    }
  }
  return null
}

/** 各項目を別々に調べる。空欄や隣接する項目を連結して数字を作らない。 */
export function hasTwelveDigits(...fields: readonly (string | null | undefined)[]) {
  return fields.some((text) => text != null && findTwelveDigits(text) !== null)
}
