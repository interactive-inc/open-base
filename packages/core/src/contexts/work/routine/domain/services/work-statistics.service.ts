type Account = Readonly<{ kind: "human" | "ai"; ownerAccountId: string | null }> | null
type Count = Readonly<{
  accountId: string
  viaAgentId: string | null
  workId: string
  day: string
  outcome: string
  count: number
}>
type Row = Count &
  Readonly<{
    humanId: string | null
    executorKind: "human" | "ai" | "delegated" | "unknown"
  }>
type Props = Readonly<{
  counted: readonly (Count & Readonly<{ snapshotKind: "human" | "ai" | null }>)[]
  accountOf: (accountId: string) => Account
}>

/** 閲覧できる実績を、責任者と実際に作業した主体を区別して数える。 */
export class WorkStatisticsService {
  constructor(private readonly props: Props) {
    Object.freeze(this)
  }

  count() {
    const merged = new Map<string, Row>()
    const observedExecutors = new Map<string, Account>()

    for (const row of this.props.counted) {
      // 記録時点で人と分かるときだけ現在の台帳を参照せずに済む。不在の照合結果も保存時の検査に使う。
      if (row.snapshotKind !== "human" && !observedExecutors.has(row.accountId)) {
        const found = this.props.accountOf(row.accountId)

        observedExecutors.set(row.accountId, found === null ? null : Object.freeze({ ...found }))
      }

      const account = observedExecutors.get(row.accountId)
      const kind = row.snapshotKind ?? account?.kind

      const humanId =
        kind === "human" ? row.accountId : kind === "ai" ? (account?.ownerAccountId ?? null) : null

      const executorKind =
        kind === "ai"
          ? "ai"
          : row.viaAgentId !== null
            ? "delegated"
            : kind === "human"
              ? "human"
              : "unknown"

      const key = JSON.stringify([
        humanId,
        row.workId,
        executorKind,
        row.accountId,
        row.viaAgentId,
        row.day,
        row.outcome,
      ])

      const count = (merged.get(key)?.count ?? 0) + row.count

      if (!Number.isSafeInteger(row.count) || row.count < 0 || !Number.isSafeInteger(count)) {
        throw new RangeError("invalid_work_count")
      }

      merged.set(key, {
        humanId,
        workId: row.workId,
        executorKind,
        accountId: row.accountId,
        viaAgentId: row.viaAgentId,
        day: row.day,
        outcome: row.outcome,
        count,
      })
    }

    return { rows: [...merged.values()], observedExecutors }
  }
}
