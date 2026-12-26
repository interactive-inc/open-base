import { type ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { sameJson } from "@open-base/core/lib/utils"
import type { ClientProjectChangeValue } from "@open-base/core/work/project/domain/values/client-project-change.value"
import type { ProjectReferenceSourceValue } from "@open-base/core/work/project/domain/values/project-reference-source.value"

type Sources = Readonly<{
  customer: ProjectReferenceSourceValue
  offering: ProjectReferenceSourceValue | null
}>

/** 新しく指す参照を確かめた結果。 */
type Resolved = Readonly<{
  customer: ProjectReferenceSourceValue
  offering: ProjectReferenceSourceValue
  orderedQuantity: number | null
}>

type Props = Readonly<{
  version: ClientProjectChangeValue
  /** 参照先を確かめた台帳。案件のほかを指さない工数では null。 */
  sources: Sources | null
  /** 新しく割り当てる受注の明細の数量。保存と同時に割当の合計の上限を確かめるために持ち、版には残さない。 */
  orderedQuantity: number | null
}>

/** 案件か工数の版。受注への割当は最初の版で決め、後から変えない。 */
export class ClientProjectEntity {
  readonly version
  readonly sources
  readonly orderedQuantity

  constructor(props: Props) {
    this.version = props.version
    this.sources = props.sources
    this.orderedQuantity = props.orderedQuantity
    Object.freeze(this)
  }

  /** 最初の版。 */
  static open(
    command: ClientProjectChangeValue,
    resolved: Resolved,
  ): ClientProjectEntity | ApplicationError {
    if (command.expected_revision !== 0) {
      return new ConflictError("client_project_write_conflict")
    }

    if (command.action.kind === "effort") {
      return new ClientProjectEntity({ version: command, sources: null, orderedQuantity: null })
    }

    if (
      command.action.allocation &&
      command.action.status !== "planned" &&
      command.action.status !== "active"
    ) {
      return new ConflictError("invalid_project_allocation")
    }

    return new ClientProjectEntity({
      version: command,
      sources: {
        customer: resolved.customer,
        offering: command.action.offering_id ? resolved.offering : null,
      },
      orderedQuantity: resolved.orderedQuantity,
    }).checked()
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 次の版。変えていない参照は、前の版で確かめた台帳を引き継ぐ。 */
  change(
    command: ClientProjectChangeValue,
    resolved: Resolved,
  ): ClientProjectEntity | ApplicationError {
    const before = this.version.action

    if (command.id !== this.id || command.expected_revision !== this.revision) {
      return new ConflictError("client_project_write_conflict")
    }

    if (command.action.kind === "effort") {
      if (before.kind !== "effort" || before.project_id !== command.action.project_id) {
        return new ConflictError("client_project_write_conflict")
      }

      return new ClientProjectEntity({ version: command, sources: null, orderedQuantity: null })
    }

    if (before.kind !== "project") {
      return new ConflictError("client_project_write_conflict")
    }

    if (
      !sameJson(before.allocation, command.action.allocation) ||
      (before.allocation &&
        (before.customer_id !== command.action.customer_id ||
          before.offering_id !== command.action.offering_id ||
          before.status === "cancelled" ||
          before.status === "completed"))
    ) {
      return new ConflictError("project_allocation_fixed")
    }

    const customer =
      before.customer_id === command.action.customer_id ? this.sources?.customer : resolved.customer

    const offering =
      before.offering_id === command.action.offering_id ? this.sources?.offering : resolved.offering

    if (!customer || (command.action.offering_id && !offering)) {
      return new ConflictError("client_project_reference_unavailable")
    }

    return new ClientProjectEntity({
      version: command,
      sources: { customer, offering: command.action.offering_id ? (offering ?? null) : null },
      orderedQuantity: resolved.orderedQuantity,
    }).checked()
  }

  /**
   * 受注を割り当てられるのは、顧客と商品がこのアプリの台帳にある案件だけにする。割り当てた案件の商談は受注から分かるので、
   * 別に書くと食い違い得る。
   */
  private checked(): ClientProjectEntity | ConflictError {
    if (
      this.version.action.kind === "project" &&
      this.version.action.allocation &&
      (!this.sources?.customer.isLocal || !this.sources.offering?.isLocal)
    ) {
      return new ConflictError("project_allocation_local_only")
    }

    if (
      this.version.action.kind === "project" &&
      this.version.action.allocation &&
      this.version.action.opportunity_id
    ) {
      return new ConflictError("project_opportunity_set_by_order")
    }

    return this
  }
}
