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
  authorizationJson: string | null
  beforeJson: string | null
  afterJson: string | null
  metadataJson: string | null
  clientIp: string | null
  clientName: "web" | "cli" | "api" | "system"
  createdAt: number
}>

/** 監査の一件の全文。一覧に出さない付帯情報と接続元を含む。 */
export class AuditEventDetailValue {
  readonly eventId: Props["eventId"]
  readonly requestId: Props["requestId"]
  readonly actorAccountId: Props["actorAccountId"]
  readonly actorEmployeeId: Props["actorEmployeeId"]
  readonly action: Props["action"]
  readonly targetType: Props["targetType"]
  readonly targetId: Props["targetId"]
  readonly outcome: Props["outcome"]
  readonly reasonCode: Props["reasonCode"]
  readonly authorizationJson: Props["authorizationJson"]
  readonly beforeJson: Props["beforeJson"]
  readonly afterJson: Props["afterJson"]
  readonly metadataJson: Props["metadataJson"]
  readonly clientIp: Props["clientIp"]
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
    this.authorizationJson = props.authorizationJson
    this.beforeJson = props.beforeJson
    this.afterJson = props.afterJson
    this.metadataJson = props.metadataJson
    this.clientIp = props.clientIp
    this.clientName = props.clientName
    this.createdAt = props.createdAt
    Object.freeze(this)
  }
}
