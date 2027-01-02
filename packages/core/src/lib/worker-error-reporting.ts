import { hasTwelveDigits } from "@open-base/core/lib/utils"

type Frame = Readonly<{
  filename?: string
  function?: string
  lineno?: number
  colno?: number
  in_app?: boolean
}>

/** Worker から例外だけを報告する際の収集範囲。送信先や例外の分類は呼び出し側が決める。 */
export class WorkerErrorReporting {
  options() {
    return {
      defaultIntegrations: false as const,
      dataCollection: {
        userInfo: false,
        cookies: false,
        httpHeaders: false,
        httpBodies: [],
        urlQueryParams: false,
        graphQL: { document: false, variables: false },
        genAI: { inputs: false, outputs: false },
        mcp: { inputs: false, outputs: false },
        databaseQueryData: false,
        queues: false,
        stackFrameVariables: false,
        frameContextLines: 0,
      },
      maxBreadcrumbs: 0,
      sendClientReports: false,
      traceLifecycle: "static" as const,
      beforeSendTransaction: () => null,
    }
  }

  frames(frames: readonly Frame[] | undefined) {
    return frames
      ?.filter(
        (frame) =>
          !hasTwelveDigits(
            frame.filename,
            frame.function,
            String(frame.lineno),
            String(frame.colno),
          ) && !/[?#@]/.test(frame.filename ?? ""),
      )
      .map((frame) => ({
        filename: frame.filename,
        function: frame.function,
        lineno: frame.lineno,
        colno: frame.colno,
        in_app: frame.in_app,
      }))
  }
}
