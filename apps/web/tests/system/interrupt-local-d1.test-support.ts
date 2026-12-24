/**
 * `statement` に合う文を組み立てた後の、最初の一括の実行の直前に、別の要求を済ませるD1を返す。
 * 読んでから保存するまでの間に、同時の要求が状態を進めた場合を作る。`times` を渡すと、その回数だけ繰り返す。
 */
export function interruptLocalD1(
  database: D1Database,
  statement: RegExp,
  interrupt: () => Promise<unknown>,
  times = 1,
): D1Database {
  let remaining = times
  let armed = false
  return new Proxy(database, {
    get(target, property) {
      if (property === "prepare") {
        return (query: string) => {
          if (remaining > 0 && statement.test(query)) {
            armed = true
          }
          return target.prepare(query)
        }
      }
      if (property === "batch") {
        return async (statements: D1PreparedStatement[]) => {
          if (armed) {
            armed = false
            remaining -= 1
            await interrupt()
          }
          return target.batch(statements)
        }
      }
      return Reflect.get(target, property)
    },
  })
}
