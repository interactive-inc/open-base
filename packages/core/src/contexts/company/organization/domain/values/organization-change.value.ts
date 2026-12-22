import { type CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import {
  type OrganizationUnitPeriod,
  type OrganizationUnitSnapshot,
} from "@open-base/core/company/organization/lib/organization-unit"
import {
  type OrgAssignmentPeriod,
  type OrgResponsibilityPeriod,
  type WorkforceSchedule,
} from "@open-base/core/company/workforce/lib/workforce-schedule"
import {
  type OrganizationUnitId,
  type PersonnelActionId,
} from "@open-base/core/company/kernel/lib/workforce-id"
import { type OrganizationChangeValidationError } from "@open-base/core/company/organization/domain/errors"
import { type CompanyPermissionKey } from "@open-base/core/company/workforce/lib/iam/company-permission-key"
import { type CompanyResourceType } from "@open-base/core/company/revision/lib/company-resource-type"
import { type CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"

export type OrganizationUnitIdentity = Readonly<{
  id: OrganizationUnitId
  createdAt: number
}>

export type EvidenceReference = Readonly<{
  context: string
  kind: string
  id: string
  version: string
}>

export type OrganizationChangeSet = Readonly<{
  operationId: PersonnelActionId
  expectedRevision: number
  asOf: CalendarDate
  recordedAt: number
  actorAccountId: string
  reason: string
  evidenceReferences: ReadonlyArray<EvidenceReference>
  organizationUnits: ReadonlyArray<OrganizationUnitIdentity>
  unitPeriods: ReadonlyArray<OrganizationUnitPeriod>
  assignments: ReadonlyArray<OrgAssignmentPeriod>
  responsibilities: ReadonlyArray<OrgResponsibilityPeriod>
}>

export type WorkforceSnapshotReadResult =
  | Readonly<{ ok: true; schedules: ReadonlyArray<WorkforceSchedule> }>
  | Readonly<{ ok: false; cause: unknown }>

export type WorkforceSnapshotReadPort = {
  readAllSnapshot(asOf?: CalendarDate): Promise<WorkforceSnapshotReadResult>
}

export type OrganizationUnitSnapshotReadResult =
  | Readonly<{ ok: true; snapshot: OrganizationUnitSnapshot }>
  | Readonly<{ ok: false; cause: unknown }>

export type OrganizationRevisionReadResult =
  | Readonly<{ ok: true; revision: number }>
  | Readonly<{ ok: false; cause: unknown }>

export type OrganizationUnitReadPort = {
  readSnapshot(asOf: CalendarDate): Promise<OrganizationUnitSnapshotReadResult>
  readRevision(): Promise<OrganizationRevisionReadResult>
}

export type OrganizationChangeWriteResult =
  | Readonly<{ ok: true; revision: number; replayed: boolean }>
  | Readonly<{ ok: false; kind: "conflict"; actualRevision: number }>
  | Readonly<{ ok: false; kind: "operation_conflict" }>
  | Readonly<{ ok: false; kind: "unavailable"; cause: unknown }>

export type OrganizationChangeReplayReadResult =
  | Readonly<{ ok: true; kind: "not_found" }>
  | Readonly<{ ok: true; kind: "replayed"; revision: number }>
  | Readonly<{ ok: false; kind: "operation_conflict" }>
  | Readonly<{ ok: false; kind: "unavailable"; cause: unknown }>

export type OrganizationChangeWritePort = {
  findReplay(change: OrganizationChangeSet): Promise<OrganizationChangeReplayReadResult>
  append(change: OrganizationChangeSet): Promise<OrganizationChangeWriteResult>
}

export type OrganizationChangeServiceResult =
  | Readonly<{ kind: "applied"; revision: number; replayed: boolean }>
  | Readonly<{ kind: "conflict"; actualRevision: number }>
  | Readonly<{ kind: "operation_conflict" }>
  | Readonly<{ kind: "invalid"; error: OrganizationChangeValidationError }>
  | Readonly<{ kind: "unavailable"; cause: unknown }>

export type ValidateOrganizationChangeResult =
  | Readonly<{ kind: "valid"; resultingRevision: number }>
  | Exclude<OrganizationChangeServiceResult, Readonly<{ kind: "applied" }>>

export type OrganizationChangeReadPorts = Readonly<{
  organization: OrganizationUnitReadPort
  workforce: WorkforceSnapshotReadPort
}>

type Props = Readonly<{
  resourceTypes: readonly CompanyResourceType[]
}>

export class OrganizationChangeValue {
  readonly resourceTypes

  constructor(props: Props) {
    this.resourceTypes = Object.freeze([...new Set(props.resourceTypes)])
    Object.freeze(this)
  }

  /**
   * 組織変更で資源種別ごとに要求するCompany権限。いずれか一つを持てば変更できる。
   * 写像の無い種別は専用の書込経路だけで扱い、組織変更では拒否する。
   */
  private static readonly organizationChangePermissions: Readonly<
    Partial<Record<CompanyResourceType, ReadonlyArray<CompanyPermissionKey>>>
  > = Object.freeze({
    "legal-entity": ["org:write"],
    "company-profile": ["org:write"],
    site: ["org:write"],
    workplace: ["org:write"],
    "organization-unit": ["org:write"],
    assignment: ["org:write"],
    "reporting-relation": ["org:write"],
    job: ["org:write"],
    "organizational-office": ["org:write"],
    "office-assignment": ["org:write"],
    responsibility: ["org:write"],
    "authority-scope": ["org:write"],
    "responsibility-assignment": ["org:write"],
    "collective-body": ["org:write"],
    "collective-body-membership": ["org:write"],
    "organizational-authority": ["org:write"],
    person: ["employee:write"],
    employee: ["employee:write"],
    employment: ["employee:write"],
    grade: ["master:grade:write"],
    position: ["master:position:write"],
    "grade-assignment": ["employee:write", "employee:write:attributes"],
  })

  /**
   * 会社全体の変更資格に加え、変更するすべての資源種別の個別権限を要求する。
   * 種別が空、または写像の無い種別を含む場合は拒否する。
   */
  canBeAppliedBy(actor: CompanyActorValue): boolean {
    if (!actor.hasCapability("company:write") || this.resourceTypes.length === 0) return false
    return this.resourceTypes.every((type) => {
      const permissions = OrganizationChangeValue.organizationChangePermissions[type]
      if (permissions === undefined) return false
      return permissions.some((permission) => actor.hasPermission(permission))
    })
  }
}
