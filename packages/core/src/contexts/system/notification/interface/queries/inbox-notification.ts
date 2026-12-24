type Reference = Readonly<{ type: string; id: string }>

/** 受信箱の一件。`id` は受け取った人ごとの配信の識別子、`messageId` は一緒に受け取った人と同じ本文の識別子。 */
export type InboxNotification = Readonly<{
  id: string
  messageId: string
  kind: string
  title: string
  body: string | null
  source: Reference | null
  action: Reference | null
  resourceScope: Reference | null
  priority: "low" | "normal" | "high" | "critical"
  sender: Readonly<{ accountId: string | null; label: string | null }> | null
  deliveredAt: Date
  readAt: Date | null
}>
