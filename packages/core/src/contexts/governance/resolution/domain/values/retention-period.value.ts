type Props = Readonly<{
  document: "minutes" | "minutes_copy" | "written_consents"
  place: "head_office" | "branch"
  years: number
  /** 会日か、決議があったとみなされた日。 */
  from: string
}>

/**
 * 備え置く書類と場所と、最後の日。本店の議事録、支店の議事録の写し、本店の決議の省略の書面。「ある日から何年間」は民法140条
 * により初日を算入せず翌日から起算し、143条2項により最後の年の起算日に応当する日の前日に満了する。応当する日が無ければ、
 * その月の末日に満了する。
 */
export class RetentionPeriodValue {
  readonly document
  readonly place
  readonly years
  readonly keep_until: string

  constructor(props: Props) {
    this.document = props.document
    this.place = props.place
    this.years = props.years

    const start = new Date(`${props.from}T00:00:00Z`)

    start.setUTCDate(start.getUTCDate() + 1)

    const year = start.getUTCFullYear() + props.years
    const monthEnd = new Date(Date.UTC(year, start.getUTCMonth() + 1, 0)).getUTCDate()

    this.keep_until = new Date(
      Date.UTC(year, start.getUTCMonth(), Math.min(start.getUTCDate() - 1, monthEnd)),
    )
      .toISOString()
      .slice(0, 10)

    Object.freeze(this)
  }
}
