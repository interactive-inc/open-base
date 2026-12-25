export const CONTACT_PERMISSION_KEYS = ["contact:read", "contact:write"] as const

const DESCRIPTIONS: Readonly<Record<(typeof CONTACT_PERMISSION_KEYS)[number], string>> = {
  "contact:read":
    "社外の人物、所属、組織、部署の連絡先と、宣伝のメールの同意と拒否、電話を断られた記録を参照する",
  "contact:write":
    "社外の連絡先を登録し訂正し、宣伝のメールの同意と拒否、電話を断られたことを記録する",
}

export const CONTACT_PERMISSION_ENTRIES = CONTACT_PERMISSION_KEYS.map((key) => ({
  key,
  category: "contact",
  featureKey: "contact",
  description: DESCRIPTIONS[key],
}))
