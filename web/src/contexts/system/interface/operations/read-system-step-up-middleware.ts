import { requireSystemStepUp } from "@system/interface/middlewares/require-system-step-up"

/** 業務の確定前に、現在のアカウントの短命な再認証を照合する共通処理を返す。 */
export function readSystemStepUpMiddleware() {
  return requireSystemStepUp
}
