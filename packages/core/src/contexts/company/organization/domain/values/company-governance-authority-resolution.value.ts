import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"

type CompanyCollectiveDecisionSnapshot = Readonly<{
  collectiveBodyId: string
  votingMemberCount: number
  quorumRequired: number
  approvalRequired: number
  decisionRule: "unanimity" | "majority" | "qualified-majority"
}>

type CompanyGovernanceAuthorityQualification = Readonly<{
  criterionIndex: number
  responsibilityId: string
  responsibilityRevision: number
  assignmentId: string
  assignmentRevision: number
  holderType: "employee" | "organizational-office" | "collective-body"
  holderId: string
  authorityScopeId: string | null
  authorityScopeRevision: number | null
  delegationAllowed: boolean
  employmentId: string
  employmentRevision: number
  accountEmployeeLinkId: string
  accountEmployeeLinkRevision: number
  collectiveDecision: CompanyCollectiveDecisionSnapshot | null
}>

type CompanyGovernanceAuthorityCandidate = Readonly<{
  employeeId: string
  accountId: string
  qualifications: ReadonlyArray<CompanyGovernanceAuthorityQualification>
}>

type CompanyGovernanceAuthorityExclusion = Readonly<{
  employeeId: string
  accountId: string
  reason: "subject"
}>

/** ある会社版と日付で、条件に当てはまった人とその根拠、除いた人をまとめた答え。 */
export type CompanyGovernanceAuthorityResolution<Day extends string = CalendarDate> = Readonly<{
  snapshot: Readonly<{
    schemaVersion: 1
    source: "company-resource"
    asOf: Day
    organizationRevision: number
  }>
  candidates: ReadonlyArray<CompanyGovernanceAuthorityCandidate>
  exclusions: ReadonlyArray<CompanyGovernanceAuthorityExclusion>
}>
