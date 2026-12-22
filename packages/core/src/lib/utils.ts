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
export function calendarDate(timestamp: string, zone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: zone,
  }).formatToParts(new Date(timestamp))
  return ["year", "month", "day"].map((type) => parts.find((p) => p.type === type)?.value).join("-")
}

/**
 * HTML テンプレートへ差し込む文字列の特殊文字を実体参照へ変換する。
 * メール本文など、ユーザー由来の値を HTML に埋め込む箇所で使う。
 */
export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
}
