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
  /** 版の記録と同じバッチで流す監査の文。`action` を省くと版の保存（`<target>.record.saved`）として残す。 */
  audit: (
    target: string,
    id: string,
    revision: number,
    action?: string,
  ) => ReadonlyArray<D1PreparedStatement>
}>
