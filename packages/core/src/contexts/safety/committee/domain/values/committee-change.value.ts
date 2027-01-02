import { hasUniqueKeys } from "@open-base/core/lib/utils"
import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  kind: "safety" | "health" | "safety_and_health"
  name: string
  workplace: string
  members: {
    employee_id: string
    seat:
      | "other"
      | "chair"
      | "safety_manager"
      | "health_supervisor"
      | "occupational_physician"
      | "safety_experienced"
      | "health_experienced"
      | "measurement_expert"
    recommended: boolean
  }[]
  status: "active" | "dissolved"
  reason: string | null
}>

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const text = (max: number) => z.string().trim().min(1).max(max)

/** 委員会の種類。安全委員会（17条）、衛生委員会（18条）、安全衛生委員会（19条）。 */
const COMMITTEE_KINDS = ["safety", "health", "safety_and_health"] as const

/**
 * 委員の区分。事業の実施を統括管理する者などの議長（各条2項1号）、安全管理者、衛生管理者、産業医、安全に関し経験を有する
 * 労働者、衛生に関し経験を有する労働者、作業環境測定士（18条3項、19条3項）、その他。事業者が指名した区分を残す。
 */
const COMMITTEE_SEATS = [
  "chair",
  "safety_manager",
  "health_supervisor",
  "occupational_physician",
  "safety_experienced",
  "health_experienced",
  "measurement_expert",
  "other",
] as const

/**
 * 委員。Companyの従業員の識別子で指す。`recommended` は労働組合か労働者の過半数を代表する者の推薦に基づいて指名した
 * か（17条4項）。推薦の割合が足りるかは判定しない。
 */
const committeeMemberSchema = z.strictObject({
  employee_id: z.string().regex(/^\S{1,128}$/),
  seat: z.enum(COMMITTEE_SEATS),
  recommended: z.boolean(),
})

const schema = z
  .strictObject({
    id,
    expected_revision: revision,
    kind: z.enum(COMMITTEE_KINDS),
    name: text(200),
    workplace: text(200),
    members: z.array(committeeMemberSchema).min(1).max(100),
    status: z.enum(["active", "dissolved"]),
    reason: text(1000).nullable(),
  })
  .refine((value) => hasUniqueKeys(value.members, (member) => member.employee_id), {
    message: "duplicate member",
    path: ["members"],
  })

/**
 * 委員会の版。種類は最初の版から変えない。委員の入れ替えは版で残し、議長は一人（各条2項ただし書）。取り消しは解散
 * （`dissolved`）の版で残し、それより後の版を足さない。構成が法令に足りるかは判定しない。
 */
export class CommitteeChangeValue {
  readonly id
  readonly expected_revision
  readonly kind
  readonly name
  readonly workplace
  readonly members
  readonly status
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.kind = value.kind
    this.name = value.name
    this.workplace = value.workplace
    this.members = value.members
    this.status = value.status
    this.reason = value.reason
    Object.freeze(this)
  }
}
