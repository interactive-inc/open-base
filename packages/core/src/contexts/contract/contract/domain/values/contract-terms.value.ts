type Version = Readonly<{
  revision: number
  status: string
  /** 版の種類。`amended` だけが、条件の変わる日を持つ。 */
  change: Readonly<{ type: string; effective_on?: string | undefined }>
  counterparty_id: string
  counterparty_role: string
  concluded_on: string | null
  starts_on: string
  ends_on: string | null
  terminated_on: string | null
  /** 金額の決め方を、比べられる文字列にしたもの。 */
  pricing: string
}>

type Props = Readonly<{ versions: readonly Version[] }>

/** ある日から効く、一つの版の条件。 */
type Period = Readonly<{ from: string; version: Version }>

/**
 * 契約の全ての版から求めた、いつどの版の条件が効くか。更新と変更は効く日より前に合意して記録するので、最新の版が今日の条件とは限らない。
 * 更新は次の期間の初日から、変更は効力の生じる日から効き、それまでは前の版の条件が続く。訂正は直した版の条件を初めから置き換える。
 * 解約は、解約の日で終わりを切る。
 */
export class ContractTermsValue {
  private readonly versions

  constructor(props: Props) {
    this.versions = props.versions
    Object.freeze(this)
  }

  /** 渡した期間の全ての日に、同じ金額の条件で効いている版。効かない日があるか、途中で金額の条件が変わるなら null。 */
  over(from: string, to: string): Version | null {
    const head = this.versions.at(-1)

    if (!head || (head.status !== "active" && head.status !== "terminated")) {
      return null
    }

    if (head.status === "terminated" && (head.terminated_on === null || head.terminated_on < to)) {
      return null
    }

    const periods = this.periods()
    const first = periods.findLastIndex((period) => period.from <= from)
    const covering = first < 0 ? [] : periods.slice(first).filter((period) => period.from <= to)
    const last = covering.at(-1)?.version

    if (!last || (last.ends_on !== null && last.ends_on < to)) {
      return null
    }

    return covering.every((period) => ContractTermsValue.sameBilling(period.version, last))
      ? last
      : null
  }

  /** 指定の版が、その期間に効いている条件と同じ内容で合意した版か。締結前の版と、金額の条件が違う版は指せない。 */
  agreesWith(revision: number, from: string, to: string): boolean {
    const terms = this.over(from, to)
    const chosen = this.versions.find((version) => version.revision === revision)

    return (
      terms !== null &&
      chosen?.status === "active" &&
      chosen.counterparty_id === terms.counterparty_id &&
      chosen.starts_on <= from &&
      (chosen.ends_on === null || chosen.ends_on >= to) &&
      ContractTermsValue.sameBilling(chosen, terms)
    )
  }

  /** 指定の版が、その相手と締結した版か。 */
  isConcludedWith(revision: number, counterpartyId: string): boolean {
    return this.versions.some(
      (version) =>
        version.revision === revision &&
        version.status === "active" &&
        version.counterparty_id === counterpartyId,
    )
  }

  private periods() {
    return this.versions
      .filter((version) => version.status === "active" || version.status === "terminated")
      .reduce<readonly Period[]>((periods, version) => {
        const last = periods.at(-1)

        // 解約の版は条件を変えない。終わりの日は最新の版から読む。
        if (!last) {
          return [{ from: version.starts_on, version }]
        }

        if (version.change.type === "terminated") {
          return periods
        }

        if (version.change.type !== "amended" && version.change.type !== "renewed") {
          const from = last.from === last.version.starts_on ? version.starts_on : last.from

          return [...periods.slice(0, -1), { from, version }]
        }

        const from = version.change.effective_on ?? version.starts_on

        return [...periods.filter((period) => period.from < from), { from, version }]
      }, [])
  }

  /** 定期の契約は、周期を数える起点の日も同じであることを求める。 */
  private static sameBilling(a: Version, b: Version) {
    return (
      a.pricing === b.pricing &&
      (a.starts_on === b.starts_on || !a.pricing.includes('"method":"recurring"'))
    )
  }
}
