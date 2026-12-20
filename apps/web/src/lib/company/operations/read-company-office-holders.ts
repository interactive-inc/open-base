import { openCompanyResources } from "@open-base/core/company/revision/interface/operations/open-company-resources"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/definitions/calendar-date.definition"
import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"

/** 役職の任期、その職位、役職の版。ある日に有効な版を同じ会社版で読んだもの。 */
export type CompanyOfficeHolder = Readonly<{
  office_assignment_id: string
  office_assignment_revision: number
  employee_id: string
  office_id: string
  office_revision: number
  office_name: string
  position_id: string
  position_revision: number
  position_name: string
  organization_revision: number
}>

/**
 * 役職の任期（office-assignment）ごとに、ある日に有効な任期、その職位（organizational-office）、役職（position）の版を
 * 同じ会社版で読む公開境界。その日に有効でない任期は返さない。会議の出席者と決議の省略の対象者の版を固定するために使い、
 * 氏名は読まない。
 */
export async function readCompanyOfficeHolders(
  input: Readonly<{
    database: D1Database
    organizationId: string
    officeAssignmentIds: ReadonlyArray<string>
    effectiveOn: CalendarDate
  }>,
): Promise<ReadonlyMap<string, CompanyOfficeHolder> | Error> {
  const ids = [...new Set(input.officeAssignmentIds)]
  if (ids.length === 0) return new Map()
  if (
    !ResourceRevisionValue.isIdentifier(input.organizationId) ||
    ids.length > 100 ||
    !ids.every((id) => ResourceRevisionValue.isIdentifier(id))
  )
    return new Error("Invalid Company office holder query")
  const repository = openCompanyResources({ database: input.database })
  const assignments = await repository.findMany({
    organizationId: input.organizationId,
    types: ["office-assignment"],
    ids,
    effectiveOn: input.effectiveOn,
  })
  if (!assignments.ok) return asError(assignments.cause)
  const organizationRevision = assignments.organizationRevision
  const officeIds = [
    ...new Set(
      assignments.resources.flatMap(
        (resource) => resource.readText("organizationalOfficeId") ?? [],
      ),
    ),
  ]
  if (officeIds.length === 0) return new Map()
  const offices = await repository.findMany({
    organizationId: input.organizationId,
    types: ["organizational-office"],
    ids: officeIds,
    effectiveOn: input.effectiveOn,
    organizationRevision,
  })
  if (!offices.ok) return asError(offices.cause)
  const positionIds = [
    ...new Set(offices.resources.flatMap((resource) => resource.readText("positionId") ?? [])),
  ]
  const positions =
    positionIds.length === 0
      ? { ok: true as const, resources: [] }
      : await repository.findMany({
          organizationId: input.organizationId,
          types: ["position"],
          ids: positionIds,
          effectiveOn: input.effectiveOn,
          organizationRevision,
        })
  if (!positions.ok) return asError(positions.cause)
  const officeById = new Map(offices.resources.map((office) => [office.id, office]))
  const positionById = new Map(positions.resources.map((position) => [position.id, position]))
  const holders = new Map<string, CompanyOfficeHolder>()
  for (const assignment of assignments.resources) {
    const employeeId = assignment.readText("employeeId")
    const office = officeById.get(assignment.readText("organizationalOfficeId") ?? "")
    const position = positionById.get(office?.readText("positionId") ?? "")
    const officeName = office?.readText("officialName")
    const positionName = position?.readText("officialName")
    if (!employeeId || !office || !position || !officeName || !positionName) continue
    holders.set(assignment.id, {
      office_assignment_id: assignment.id,
      office_assignment_revision: assignment.revision,
      employee_id: employeeId,
      office_id: office.id,
      office_revision: office.revision,
      office_name: officeName,
      position_id: position.id,
      position_revision: position.revision,
      position_name: positionName,
      organization_revision: organizationRevision,
    })
  }
  return holders
}

function asError(cause: unknown): Error {
  return cause instanceof Error ? cause : new Error("Company office holder read failed")
}
