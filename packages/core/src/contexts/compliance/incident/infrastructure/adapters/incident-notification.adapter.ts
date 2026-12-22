import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemNotificationPublicationBatch } from "@open-base/core/system/notification/interface/operations/system-notification-publication-batch"
import type { IncidentDeadlineKind } from "@open-base/core/compliance/incident/lib/reporting/reporting-input-rules"

export type IncidentReminder = Readonly<{
  incidentId: string
  revision: number
  deadline: IncidentDeadlineKind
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
    const publicationBatch = new SystemNotificationPublicationBatch(this.c)

    return publicationBatch.execute({
      inputs: [
        {
          message: {
            id: this.c.var.uuid(),
            kind: "incident:deadline_reminded",
            title: `事故と漏えいの${DEADLINE_LABELS[input.deadline]}は${input.dueOn}です`,
            body: null,
            source: { type: "compliance:incident", id: input.incidentId },
            action: null,
            resourceScope: null,
            priority: "high",
            publicationKey: input.publicationKey,
            createdAt: now,
          },
          deliveries: [
            {
              id: this.c.var.uuid(),
              recipientAccountId: input.accountId,
              deliveredAt: now,
            },
          ],
        },
      ],
    })
  }
}
