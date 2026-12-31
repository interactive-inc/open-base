import { bytesToBase64Url } from "@open-base/core/lib/utils"

/** サインインの一往復だけに使う32バイトの乱数を、URLに載せられる形にする。 */
export function createSignInToken(): string {
  return bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32)))
}
