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
    guards?: readonly D1PreparedStatement[],
  ) => Promise<void>
  /**
   * 変更を監査に残す文を返す。書き込みを組み立てるときだけ呼び、返した文を書き込みと同じバッチに並べる。監査を残すと
   * 決めた閲覧のほかは、読み取りでは呼ばない。`action` は `<対象の種類>.record.saved` のような操作の名前で、呼ぶ側が必ず決める。
   *
   * 省ける項目は、呼ぶ側が要るときだけ渡す。渡されたものは必ず残す。`System` の監査に残す入口は、`PrepareChangeAudit` で
   * 文にする。
   */
  audit: (
    props: Readonly<{
      targetType: string
      /** 記録がまだ無い対象（入社を申請した従業員など）は null。 */
      targetId: string | null
      /** 版を持たない対象では省く。 */
      revision?: number
      action: string
      /** 監査の記録のID。対象が自分の行に持つときだけ渡す。省けば、残す側が決める。 */
      eventId?: string
      /** 判断の種類など、短い理由の符号。 */
      reasonCode?: string
      before?: Readonly<Record<string, unknown>>
      after?: Readonly<Record<string, unknown>>
      metadata?: Readonly<Record<string, unknown>>
    }>,
  ) => ReadonlyArray<D1PreparedStatement>
}>
