import type { Context } from "@open-base/core/lib/database/execution-context"
import { PrepareSystemNotification } from "@open-base/core/messaging/notification/interface/operations/prepare-system-notification"

type IncidentReminder = Readonly<{
  incidentId: string
  revision: number
  deadline: "preliminary" | "final" | "gdpr"
  dueOn: string
  accountId: string
  publicationKey: string
}>

const DEADLINE_LABELS = {
  preliminary: "速報の目安",
  final: "確報の期限",
  gdpr: "GDPRの通知の期限",
} as const

export class IncidentNotificationAdapter {
  constructor(private readonly c: Context) {}
  publication(input: IncidentReminder, now: Date) {
    return new PrepareSystemNotification(this.c).execute({
      recipientAccountIds: [input.accountId],
      kind: "incident:deadline_reminded",
      title: `事故と漏えいの${DEADLINE_LABELS[input.deadline]}は${input.dueOn}です`,
      source: { type: "compliance:incident", id: input.incidentId },
      priority: "high",
      publicationKey: input.publicationKey,
      createdAt: now,
    })
  }
}
