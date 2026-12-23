/** 有効期間の形と、宣伝のメールの同意をメールアドレスだけが持つことを確かめる。 */
function isConsistentContact(
  this: void,
  value: {
    channel: { type: "email" | "phone" | "address" }
    valid_from: string | null
    valid_until: string | null
    marketing_email: object | null
  },
) {
  return (
    (value.valid_from === null ||
      value.valid_until === null ||
      value.valid_from < value.valid_until) &&
    (value.marketing_email === null || value.channel.type === "email")
  )
}

export const contactRules = Object.freeze({ isConsistentContact })
