type Props = Readonly<{ createdAt: number; startsAt: number; endsAt: number; maximumMs?: number }>

/** 代理の開始は登録時刻以降。許可する最長期間は手続きごとに指定できる。 */
export class DelegationWindowValue {
  readonly valid: boolean

  constructor(props: Props) {
    this.valid =
      Number.isFinite(props.createdAt) &&
      Number.isFinite(props.startsAt) &&
      Number.isFinite(props.endsAt) &&
      props.createdAt <= props.startsAt &&
      props.startsAt < props.endsAt &&
      (props.maximumMs === undefined || props.endsAt - props.startsAt <= props.maximumMs)

    Object.freeze(this)
  }
}
