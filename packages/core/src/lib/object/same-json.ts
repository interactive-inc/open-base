/** 再送時に JSON オブジェクトのキー順だけが異なる場合も同一とみなす。配列の順序は保持する。 */
export function sameJson(left: unknown, right: unknown): boolean {
  function ordered(_key: string, value: unknown): unknown {
    if (value === null || typeof value !== "object" || Array.isArray(value)) return value
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, Reflect.get(value, key)]),
    )
  }
  return JSON.stringify(left, ordered) === JSON.stringify(right, ordered)
}
