import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"

type Props = Readonly<{
  eventId: string
  requestId: string
  actorAccountId: AccountIdValue["value"] | null
  actorEmployeeId: EmployeeId | null
  action: string
  targetType: string | null
  targetId: string | null
  outcome: "succeeded" | "denied" | "failed"
  reasonCode: string | null
  clientName: "web" | "cli" | "api" | "system"
  createdAt: number
}>

/** 監査の一覧に出す一件。今の語彙に無い昔の操作名も、保存したまま読み戻す。 */
export class AuditEventSummaryValue {
  readonly eventId: Props["eventId"]
  readonly requestId: Props["requestId"]
  readonly actorAccountId: Props["actorAccountId"]
  readonly actorEmployeeId: Props["actorEmployeeId"]
  readonly action: Props["action"]
  readonly targetType: Props["targetType"]
  readonly targetId: Props["targetId"]
  readonly outcome: Props["outcome"]
  readonly reasonCode: Props["reasonCode"]
  readonly clientName: Props["clientName"]
  readonly createdAt: Props["createdAt"]

  constructor(props: Props) {
    this.eventId = props.eventId
    this.requestId = props.requestId
    this.actorAccountId = props.actorAccountId
    this.actorEmployeeId = props.actorEmployeeId
    this.action = props.action
    this.targetType = props.targetType
    this.targetId = props.targetId
    this.outcome = props.outcome
    this.reasonCode = props.reasonCode
    this.clientName = props.clientName
    this.createdAt = props.createdAt
    Object.freeze(this)
  }
}
