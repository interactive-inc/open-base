/** 年度ごとの数えた件数。受け付けた年度の通報を、今の状態で数える。 */
export type WhistleblowingSummaryCounts = Readonly<{
  received: number
  inProgress: number
  closed: number
  corrected: number
}>

/** 示す件数。伏せた件数は null。 */
type WhistleblowingSummaryBucket = Readonly<{
  received: number | null
  in_progress: number | null
  closed: number | null
  corrected: number | null
  suppressed: boolean
}>

export class SuppressWhistleblowingSummaryService {
  /** 運用の実績の概要で、件数を伏せる下限の既定。これより少ない件数は示さない。 */
  static readonly WHISTLEBLOWING_SUMMARY_DEFAULT_MINIMUM = 5

  /** 設定できる下限の範囲。1件ずつ示すと通報者が推知されうるため、2より小さくはできない。 */
  private static readonly MINIMUM_RANGE = { min: 2, max: 1000 } as const

  /**
   * `WHISTLEBLOWING_SUMMARY_MINIMUM_COUNT` を読む。未設定なら既定の5。整数でないか範囲の外なら Error を返し、
   * 合成側はそのまま集計を断る。
   */
  parseWhistleblowingSummaryMinimum(value: string | undefined): number | Error {
    if (value === undefined || value === "") {
      return SuppressWhistleblowingSummaryService.WHISTLEBLOWING_SUMMARY_DEFAULT_MINIMUM
    }

    if (!/^[0-9]{1,4}$/u.test(value)) {
      return new Error("whistleblowing summary minimum is invalid")
    }

    const parsed = Number(value)

    return parsed >= SuppressWhistleblowingSummaryService.MINIMUM_RANGE.min &&
      parsed <= SuppressWhistleblowingSummaryService.MINIMUM_RANGE.max
      ? parsed
      : new Error("whistleblowing summary minimum is out of range")
  }

  /**
   * 小さな件数を伏せる。下限より少ない件数（0を含む）は示さない。受け付けた件数は対応中と終了の和なので、
   * どちらか一方だけを伏せると差から求まる。そのときは両方を伏せる。受け付けた件数を伏せたときは、その内訳も
   * 下限より少ないので伏せる。是正の措置ありは対応中と終了の両方にまたがり、差から求まらないので単独で扱う。
   */
  suppressWhistleblowingSummary(
    counts: WhistleblowingSummaryCounts,
    minimum: number,
  ): WhistleblowingSummaryBucket {
    const shown = (value: number) => (value >= minimum ? value : null)
    const received = shown(counts.received)
    let inProgress = received === null ? null : shown(counts.inProgress)
    let closed = received === null ? null : shown(counts.closed)

    if ((inProgress === null) !== (closed === null)) {
      inProgress = null
      closed = null
    }

    const corrected = received === null ? null : shown(counts.corrected)

    return {
      received,
      in_progress: inProgress,
      closed,
      corrected,
      suppressed: [received, inProgress, closed, corrected].includes(null),
    }
  }

  /**
   * 年度の初日と末日。年度は会社の年度の始まりの月から12か月で、始まりの月が1月でなければ始まった年で呼ぶ。
   * 集計はこの粒度だけを持つ。粒度を細かくすると、粒度の違う集計の差から伏せた件数が求まるため。
   */
  whistleblowingSummaryPeriod(year: number, startMonth: number) {
    const pad = (value: number) => String(value).padStart(2, "0")
    const from = `${year}-${pad(startMonth)}-01`
    const end = new Date(Date.UTC(year + 1, startMonth - 1, 1) - 86400000)

    return {
      year,
      from,
      to: `${end.getUTCFullYear()}-${pad(end.getUTCMonth() + 1)}-${pad(end.getUTCDate())}`,
    }
  }
}
