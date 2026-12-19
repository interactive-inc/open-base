// spy の設定前に元の実装を保持し、呼び出し時には実際のインスタンスを必須にする。
export function captureMethod<
  Key extends string,
  T extends Record<Key, (...args: never[]) => unknown>,
>(prototype: T, key: Key) {
  const original = prototype[key]
  return (instance: T, ...args: Parameters<T[Key]>): ReturnType<T[Key]> =>
    Reflect.apply(original, instance, args)
}
