const APPLICATION_STATUSES = [
  "screening",
  "offer_proposed",
  "offered",
  "accepted",
  "handed_over",
  "rejected",
  "declined",
  "withdrawn",
  "cancelled",
] as const

export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number]

type Application = Readonly<{
  applied_on: string
  status: ApplicationStatus
  evaluations: readonly Readonly<{ evaluated_on: string }>[]
  offer: object | null
  response: Readonly<{ answer: "accepted" | "declined"; responded_on: string }> | null
  closed_on: string | null
  handover: object | null
  change: Readonly<{ type: string }>
}>

/** 選考を終えた状態。消去の期限はこの状態になった日から数える。 */
const CLOSED_STATUSES: readonly ApplicationStatus[] = [
  "rejected",
  "declined",
  "withdrawn",
  "cancelled",
]

const OFFER_STATUSES: readonly ApplicationStatus[] = [
  "offer_proposed",
  "offered",
  "accepted",
  "handed_over",
]

const STATUS_BY_CHANGE: Readonly<Record<string, readonly ApplicationStatus[]>> = {
  applied: ["screening"],
  evaluated: ["screening"],
  advanced: ["screening"],
  rejected: ["rejected"],
  withdrawn: ["withdrawn"],
  offer_proposed: ["offer_proposed"],
  offered: ["offered"],
  responded: ["accepted", "declined"],
  handed_over: ["handed_over"],
  corrected: [
    "screening",
    "offer_proposed",
    "offered",
    "accepted",
    "rejected",
    "declined",
    "withdrawn",
    "cancelled",
  ],
  cancelled: ["cancelled"],
}

/** 一つの版の中で成り立つ規則。版をまたぐ規則は `ApplicationEntity` が持つ。 */
function isConsistentApplication(this: void, application: Application) {
  const responded =
    application.status === "accepted" ||
    application.status === "handed_over" ||
    application.status === "declined"

  return (
    (STATUS_BY_CHANGE[application.change.type] ?? []).includes(application.status) &&
    CLOSED_STATUSES.includes(application.status) === (application.closed_on !== null) &&
    (application.closed_on === null || application.closed_on >= application.applied_on) &&
    (!OFFER_STATUSES.includes(application.status) || application.offer !== null) &&
    responded === (application.response !== null) &&
    (application.response === null ||
      (application.response.answer === "declined") === (application.status === "declined")) &&
    (application.status !== "declined" ||
      application.closed_on === application.response?.responded_on) &&
    (application.status === "handed_over") === (application.handover !== null) &&
    application.evaluations.every((evaluation) => evaluation.evaluated_on >= application.applied_on)
  )
}

export const applicationRules = Object.freeze({
  APPLICATION_STATUSES,
  CLOSED_STATUSES,
  isConsistentApplication,
})
