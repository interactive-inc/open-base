type Resource = Readonly<{
  organizationId: string
  type: string
  id: string
  revision: number
  state: "active" | "void"
}>

type Correction = Readonly<{
  type: string
  id: string
  revision: number
  correctsRevision: number
}>

type Props = Readonly<{
  resources: readonly Resource[]
  corrections?: readonly Correction[] | undefined
}>

type Details = Props &
  Readonly<{
    expectedRevision: number
    recordedAt: number
    reason: string
    evidenceReferences?:
      | readonly Readonly<{
          context: string
          kind: string
          id: string
          version: string
        }>[]
      | undefined
  }>

/** 一度の変更で書く資源の版。同じ資源の版は入力順に連続し、訂正先はそれよりも古い版に限る。 */
export class CompanyRevisionBatchValue {
  private readonly resources: Props["resources"]
  private readonly corrections: Props["corrections"]

  constructor(props: Props) {
    this.resources = props.resources
    this.corrections = props.corrections
    Object.freeze(this)
  }

  /** 訂正の根拠を必須にするかは、変更を受け付ける業務が決める。 */
  static acceptsDetails(props: Details, historyBatch: boolean): boolean {
    return (
      Number.isSafeInteger(props.expectedRevision) &&
      props.expectedRevision >= 0 &&
      Number.isSafeInteger(props.recordedAt) &&
      props.recordedAt >= 0 &&
      props.reason.length >= 1 &&
      props.reason.length <= 2_000 &&
      props.reason.trim() === props.reason &&
      (props.evidenceReferences?.length ?? 0) <= 100 &&
      !props.evidenceReferences?.some((reference) =>
        [reference.context, reference.kind, reference.id, reference.version].some(
          (value, index) =>
            typeof value !== "string" ||
            value.length < 1 ||
            value.length > [100, 100, 512, 255][index]! ||
            value.trim() !== value,
        ),
      ) &&
      (props.corrections?.length ?? 0) <= props.resources.length &&
      props.resources.length >= 1 &&
      (historyBatch || props.resources.length <= 100)
    )
  }

  get hasRepeatedResource(): boolean {
    if (this.resources.length < 2) {
      return false
    }

    const seen = new Set<string>()

    for (const resource of this.resources) {
      const identity = `${resource.type}\u0000${resource.id}`

      if (seen.has(identity)) {
        return true
      }

      seen.add(identity)
    }

    return false
  }

  /** 検査済みの版に限る。欠番がないので、訂正する版の存在は資源ごとの最初と最後の版から判定できる。 */
  isConsistent(historyBatch: boolean): boolean {
    if (this.resources.length === 1 && !this.corrections?.length) {
      return true
    }

    const ranges = new Map<string, { first: Resource; last: number }>()
    const organizationId = this.resources[0]?.organizationId

    for (const resource of this.resources) {
      if (resource.organizationId !== organizationId) {
        return false
      }

      const identity = `${resource.type}\u0000${resource.id}`
      const range = ranges.get(identity)

      if (range === undefined) {
        ranges.set(identity, { first: resource, last: resource.revision })
      } else if (historyBatch && resource.revision === range.last + 1) {
        range.last = resource.revision
      } else {
        return false
      }
    }

    if (!this.corrections?.length) {
      return ranges.size > 0
    }

    const corrected = new Set<string>()

    for (const correction of this.corrections) {
      const identity = `${correction.type}\u0000${correction.id}`
      const range = ranges.get(identity)
      const key = `${identity}\u0000${correction.revision}`

      if (
        range === undefined ||
        range.first.type !== correction.type ||
        range.first.id !== correction.id ||
        !Number.isSafeInteger(correction.revision) ||
        correction.revision < range.first.revision ||
        correction.revision > range.last ||
        corrected.has(key) ||
        !Number.isSafeInteger(correction.correctsRevision) ||
        correction.correctsRevision < 1 ||
        correction.correctsRevision >= correction.revision
      ) {
        return false
      }

      corrected.add(key)
    }

    return true
  }

  /** 整合を確認した後で、従業員の編集だけで訂正できる範囲かを判定する。雇用の取消は、同じ原版の置き直しを伴う場合だけ。 */
  get isBasicWorkforceUpdate(): boolean {
    let hasVoid = false

    for (const resource of this.resources) {
      if (
        resource.revision <= 1 ||
        (resource.type !== "person" &&
          resource.type !== "employee" &&
          resource.type !== "employment")
      ) {
        return false
      }

      if (resource.state !== "active") {
        if (resource.type !== "employment") {
          return false
        }

        hasVoid = true
      }
    }

    if (!hasVoid) {
      return this.resources.length > 0
    }

    const sources = new Map<string, number>()

    for (const correction of this.corrections ?? []) {
      if (correction.type === "employment") {
        sources.set(`${correction.id}\u0000${correction.revision}`, correction.correctsRevision)
      }
    }

    // 同じ資源の版は連続する。末尾からたどれば、先に見つかった置き直しは必ず取消より後になる。
    const restored = new Set<string>()

    for (let i = this.resources.length - 1; i >= 0; i--) {
      const resource = this.resources[i]!

      if (resource.type !== "employment") {
        continue
      }

      const source = sources.get(`${resource.id}\u0000${resource.revision}`)
      const key = `${resource.id}\u0000${source}`

      if (resource.state === "active") {
        if (source !== undefined) {
          restored.add(key)
        }
      } else if (source === undefined || !restored.has(key)) {
        return false
      }
    }

    return true
  }
}
