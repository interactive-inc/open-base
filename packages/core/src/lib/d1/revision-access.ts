/** 版の読み書きに必要な主体、照合条件、開示記録と監査。 */
export type RevisionAccess = Readonly<{
  employeeId?: string
  today?: string
  guards: ReadonlyArray<D1PreparedStatement>
  accountId: string
  requestId: string
  now: Date
  disclose: (
    target: string,
    records: ReadonlyArray<{ id: string; revision: number }>,
  ) => Promise<void>
  /**
   * 変更を監査に残す文を返す。書き込みを組み立てるときだけ呼び、返した文を書き込みと同じバッチに並べる。読み取りでは
   * 呼ばない。`action` は `<対象の種類>.record.saved` のような操作の名前で、呼ぶ側が必ず決める。
   *
   * `before`、`after`、`metadata` は、版だけでは分からない変更の前後と補足で、呼ぶ側が要るときだけ渡す。渡されたものは
   * 必ず残す。`System` の監査に残す入口は、`PrepareChangeAudit` で文にする。
   */
  audit: (
    props: Readonly<{
      targetType: string
      /** 記録がまだ無い対象（入社を申請した従業員など）は null。 */
      targetId: string | null
      revision: number
      action: string
      before?: Readonly<Record<string, unknown>>
      after?: Readonly<Record<string, unknown>>
      metadata?: Readonly<Record<string, unknown>>
    }>,
  ) => ReadonlyArray<D1PreparedStatement>
}>
