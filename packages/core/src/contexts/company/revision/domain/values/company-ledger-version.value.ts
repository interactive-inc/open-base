import type { ReferencePeriod } from "@open-base/core/company/revision/domain/values/reference-period.value"

type Props = ReferencePeriod & Readonly<{ attributes: Readonly<Record<string, unknown>> }>

/**
 * 整合を確かめるときに見る、台帳の一つの版。期間と状態と、ほかの記録を指す値だけを読む。
 *
 * 内容の決まりは確かめない。決まりを変える前の記録が周りに一つあるだけで、関わりの無い変更まで止まるため。
 */
export class CompanyLedgerVersionValue {
  readonly organizationId
  readonly type
  readonly id
  readonly revision
  readonly state
  readonly effectiveFrom
  readonly effectiveTo
  readonly attributes

  constructor(props: Props) {
    this.organizationId = props.organizationId
    this.type = props.type
    this.id = props.id
    this.revision = props.revision
    this.state = props.state
    this.effectiveFrom = props.effectiveFrom
    this.effectiveTo = props.effectiveTo
    this.attributes = props.attributes
    Object.freeze(this)
  }

  readText(key: string): string | null {
    const value = this.attributes[key]

    return typeof value === "string" && value.length > 0 ? value : null
  }
}
