/** 業務定義と実行を読み書きする主体。権限を確かめた時刻と、同じバッチで確かめ直す文を持つ。 */
export type RoutineAccess = Readonly<{
  accountId: string
  machine: boolean
  now: Date
  guards: ReadonlyArray<D1PreparedStatement>
}>
