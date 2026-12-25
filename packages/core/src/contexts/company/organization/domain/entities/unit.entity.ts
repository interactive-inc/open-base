import {
  CompanyConflictError,
  type CompanyOperationError,
  CompanyValidationError,
} from "@open-base/core/company/kernel/domain/errors"
import type { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"

type Member = Readonly<{
  accountId: string
  /** 部署は主務（primary）か兼務（concurrent）、チームは持ち主（owner）か一員（member）。 */
  role: "primary" | "concurrent" | "owner" | "member"
  /** この人の記録の既定の置き場か。 */
  recordsByDefault: boolean
}>

type Props = Readonly<{
  id: string
  code: string
  name: string
  kind: "COMPANY" | "DIVISION" | "DEPARTMENT" | "TEAM" | "OTHER"
  parentId: string | null
  /** 発令で一員が決まる部署（appointed）か、持ち主が一員を決めるチーム（chosen）。 */
  membership: "appointed" | "chosen"
  isPrivate: boolean
  isUndisclosed: boolean
  isCharted: boolean
  purpose: string
  archivedAt: string | null
  /** 保存した版。まだ保存していないチームは 0。 */
  version: number
  members: ReadonlyArray<Member>
}>

type TeamProps = Pick<
  Props,
  "id" | "name" | "purpose" | "parentId" | "isPrivate" | "isUndisclosed" | "isCharted"
> &
  Readonly<{ ownerAccountId: string }>

type Settings = Pick<Props, "name" | "purpose" | "parentId" | "isCharted" | "archivedAt">

/**
 * 人の集まり。部署は台帳の写しなので、ここで変えられるのは非公開の印だけ。チームは設定と一員を持ち主が決める。
 */
export class UnitEntity {
  readonly id
  readonly code
  readonly name
  readonly kind
  readonly parentId
  readonly membership
  readonly isPrivate
  readonly isUndisclosed
  readonly isCharted
  readonly purpose
  readonly archivedAt
  readonly version
  readonly members

  private constructor(props: Props) {
    this.id = props.id
    this.code = props.code
    this.name = props.name
    this.kind = props.kind
    this.parentId = props.parentId
    this.membership = props.membership
    this.isPrivate = props.isPrivate
    this.isUndisclosed = props.isUndisclosed
    this.isCharted = props.isCharted
    this.purpose = props.purpose
    this.archivedAt = props.archivedAt
    this.version = props.version

    this.members = Object.freeze(
      props.members
        .map((member) => ({
          accountId: member.accountId,
          role: member.role,
          recordsByDefault: member.recordsByDefault,
        }))
        .toSorted((left, right) => left.accountId.localeCompare(right.accountId)),
    )

    Object.freeze(this)
  }

  static restore(props: Props): UnitEntity {
    return new UnitEntity(props)
  }

  /** チームを作り、作った人を持ち主にする。存在を見せないチームは、必ず非公開にする。 */
  static createTeam(props: TeamProps): UnitEntity {
    return new UnitEntity({
      id: props.id,
      code: `TEAM-${props.id.slice(0, 8)}`,
      name: props.name,
      kind: "TEAM",
      parentId: props.parentId,
      membership: "chosen",
      isPrivate: props.isPrivate || props.isUndisclosed,
      isUndisclosed: props.isUndisclosed,
      isCharted: props.isCharted,
      purpose: props.purpose,
      archivedAt: null,
      version: 0,
      members: [{ accountId: props.ownerAccountId, role: "owner", recordsByDefault: false }],
    })
  }

  findMember(accountId: string): Member | null {
    return this.members.find((member) => member.accountId === accountId) ?? null
  }

  isOwner(accountId: string): boolean {
    return this.findMember(accountId)?.role === "owner"
  }

  /** この人に、集まりがあることを見せてよいか。 */
  isVisibleTo(actor: CompanyActorValue): boolean {
    return !this.isUndisclosed || actor.managesUnits() || this.findMember(actor.accountId) !== null
  }

  /** この人が、設定と非公開の印と一員を変えられるか。部署は組織を管理する人だけ。 */
  isManagedBy(actor: CompanyActorValue): boolean {
    return actor.managesUnits() || (this.membership === "chosen" && this.isOwner(actor.accountId))
  }

  /**
   * この人が、`team` をこの集まりの下に置けるか。会社の全体の下は誰でも、部署の下はその一員、チームの下はその持ち主。
   * 存在を見せないチームの下に見えるチームを置くと、上のチームがあることが伝わるので断る。
   */
  accepts(team: UnitEntity, actor: CompanyActorValue): true | CompanyOperationError {
    if (this.archivedAt !== null) {
      return new CompanyConflictError("閉じた集まりの下には置けません", "unit_archived")
    }

    if (this.isUndisclosed && !team.isUndisclosed) {
      return new CompanyValidationError(
        "存在を見せないチームの下には、存在を見せないチームだけを置けます",
        "unit_undisclosed",
      )
    }

    const isAccepted =
      this.kind === "COMPANY" ||
      this.isManagedBy(actor) ||
      (this.membership === "appointed" && this.findMember(actor.accountId) !== null)

    return (
      isAccepted ||
      new CompanyValidationError("この集まりの下には置けません", "unit_parent_refused")
    )
  }

  /** チームの設定を書き換える。閉じるときは、記録の既定の置き場からも外す。 */
  withSettings(settings: Settings): UnitEntity | CompanyValidationError {
    if (this.membership === "appointed") {
      return this.appointed()
    }

    return new UnitEntity({
      ...this,
      name: settings.name,
      purpose: settings.purpose,
      parentId: settings.parentId,
      isCharted: settings.isCharted,
      archivedAt: settings.archivedAt,
      members:
        settings.archivedAt === null
          ? this.members
          : this.members.map((member) => ({ ...member, recordsByDefault: false })),
    })
  }

  withPrivacy(isPrivate: boolean): UnitEntity | CompanyValidationError {
    if (this.kind === "COMPANY") {
      return new CompanyValidationError("会社の全体は非公開にできません", "unit_whole_company")
    }

    if (this.isUndisclosed && !isPrivate) {
      return new CompanyValidationError(
        "存在を見せないチームは、非公開を外せません",
        "unit_undisclosed",
      )
    }

    return new UnitEntity({ ...this, isPrivate })
  }

  /** 一員を足すか、役と既定の置き場を書き換える。持ち主が居なくなる変更は断る。 */
  withMember(member: Member): UnitEntity | CompanyOperationError {
    if (this.membership === "appointed") {
      return this.appointed()
    }

    if (member.recordsByDefault && this.archivedAt !== null) {
      return new CompanyConflictError("閉じたチームは記録の置き場にできません", "unit_archived")
    }

    return this.withMembers([
      ...this.members.filter((candidate) => candidate.accountId !== member.accountId),
      member,
    ])
  }

  withoutMember(accountId: string): UnitEntity | CompanyOperationError {
    if (this.membership === "appointed") {
      return this.appointed()
    }

    return this.withMembers(this.members.filter((member) => member.accountId !== accountId))
  }

  /** 保存した版を除いて、中身が同じか。同じなら保存しない。 */
  equals(other: UnitEntity): boolean {
    return JSON.stringify({ ...this, version: 0 }) === JSON.stringify({ ...other, version: 0 })
  }

  /** 監査に残す状態。存在を見せないチームは、名前と目的を監査を読む人にも見せない。 */
  toAudit(): Readonly<Record<string, unknown>> {
    return {
      ...(this.isUndisclosed ? {} : { name: this.name, purpose: this.purpose }),
      parentId: this.parentId,
      isPrivate: this.isPrivate,
      isUndisclosed: this.isUndisclosed,
      isCharted: this.isCharted,
      archivedAt: this.archivedAt,
      members: this.membership === "chosen" ? this.members : null,
    }
  }

  private withMembers(members: ReadonlyArray<Member>): UnitEntity | CompanyConflictError {
    return members.some((member) => member.role === "owner")
      ? new UnitEntity({ ...this, members })
      : new CompanyConflictError("チームには持ち主が要ります", "unit_last_owner")
  }

  private appointed(): CompanyValidationError {
    return new CompanyValidationError(
      "部署の設定と一員は、組織の変更と発令で決まります",
      "unit_appointed",
    )
  }
}
