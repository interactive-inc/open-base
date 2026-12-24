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
   */
  audit: (
    props: Readonly<{ targetType: string; targetId: string; revision: number; action: string }>,
  ) => ReadonlyArray<D1PreparedStatement>
}>
