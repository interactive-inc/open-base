type Props = Readonly<{ now: Date }>

/** 手続き件数の推移を表示する6か月。月の境目は集計と同じ UTC で決める。 */
export class SystemCaseTrendPeriodValue {
  readonly labels: readonly string[]

  constructor(props: Props) {
    const year = props.now.getUTCFullYear()
    const month = props.now.getUTCMonth()
    const labels: string[] = []

    for (let offset = 5; offset >= 0; offset -= 1) {
      const date = new Date(Date.UTC(year, month - offset, 1))

      labels.push(
        `${String(date.getUTCFullYear())}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`,
      )
    }

    this.labels = Object.freeze(labels)
    Object.freeze(this)
  }

  get start(): Date {
    return new Date(`${this.labels[0]}-01T00:00:00Z`)
  }
}
