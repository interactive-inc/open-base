import type { ContactChangeValue } from "@open-base/core/external/contact/domain/values/contact-change.value"

export class MaySendMarketingEmailService {
  /**
   * ある日に、この連絡先へ宣伝のメールを送ってよい記録があるか。取り消していない有効なメールアドレスで、その日までに
   * 同意を受け、同意より後に拒否を受けていない場合だけ真にする。同じ日の同意と拒否は拒否を優先する。送るかどうかの
   * 判断と表示の義務は送信する側が負う。
   */
  maySendMarketingEmail(
    contact: Pick<
      ContactChangeValue,
      "channel" | "valid_from" | "valid_until" | "marketing_email" | "status"
    >,
    on: string,
  ) {
    const consent = contact.marketing_email?.consent ?? null
    const refusal = contact.marketing_email?.refusal ?? null

    return (
      contact.status === "active" &&
      contact.channel.type === "email" &&
      (contact.valid_from === null || contact.valid_from <= on) &&
      (contact.valid_until === null || on < contact.valid_until) &&
      consent !== null &&
      consent.on <= on &&
      (refusal === null || refusal.on < consent.on)
    )
  }
}
