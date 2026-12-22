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
  for (const key of keys) Reflect.deleteProperty(copy, key)
  return copy
}
