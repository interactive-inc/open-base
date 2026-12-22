import { z } from "zod"

const personnelAnnotationPropsSchema = z.object({
  id: z.uuid().lowercase(),
  employeeId: z.string(),
  kind: z.string(),
  effectiveDate: z.string(),
  fromDepartmentCode: z.string().nullable(),
  toDepartmentCode: z.string().nullable(),
  note: z.string().nullable(),
  createdAt: z.string(),
})

export type PersonnelAnnotationProps = z.infer<typeof personnelAnnotationPropsSchema>

type Props = Readonly<{
  id: string
  employeeId: string
  kind: string
  effectiveDate: string
  fromDepartmentCode: string | null
  toDepartmentCode: string | null
  note: string | null
  createdAt: string
}>

/** 旧人事注記の原記録。文字列を補正せず、確定した発令へ読み替えない。 */
export class PersonnelAnnotationEntity {
  readonly id
  readonly employeeId
  readonly kind
  readonly effectiveDate
  readonly fromDepartmentCode
  readonly toDepartmentCode
  readonly note
  readonly createdAt

  private constructor(props: Props) {
    this.id = props.id
    this.employeeId = props.employeeId
    this.kind = props.kind
    this.effectiveDate = props.effectiveDate
    this.fromDepartmentCode = props.fromDepartmentCode
    this.toDepartmentCode = props.toDepartmentCode
    this.note = props.note
    this.createdAt = props.createdAt
    Object.freeze(this)
  }

  static restore(props: unknown): PersonnelAnnotationEntity {
    return new PersonnelAnnotationEntity(personnelAnnotationPropsSchema.parse(props))
  }
}
