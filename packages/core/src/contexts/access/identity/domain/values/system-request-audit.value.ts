/** 監査に残す、要求の出どころ。入口が一度だけ決め、下の層は中身を足さずに渡す。 */
export type SystemRequestAudit = Readonly<{
  requestId: string
  clientName: "web" | "cli" | "api" | "system"
  clientIp: string | null
  externalRequestId: string | null
}>
