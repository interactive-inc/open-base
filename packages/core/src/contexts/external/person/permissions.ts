export const PERSON_PERMISSION_KEYS = [
  "person:read",
  "person:write",
  "person:note:read",
  "person:note:write",
] as const

const DESCRIPTIONS: Readonly<Record<(typeof PERSON_PERMISSION_KEYS)[number], string>> = {
  "person:read": "社外の人物の氏名、読み、状態と版を参照する",
  "person:write": "社外の人物を登録し訂正する",
  "person:note:read":
    "社外の人物へのメモを読む。個人情報として、読んだメモの識別子と版を監査に残す",
  "person:note:write": "社外の人物へのメモを書き、訂正し、取り下げる",
}

export const PERSON_PERMISSION_ENTRIES = PERSON_PERMISSION_KEYS.map((key) => ({
  key,
  category: "person",
  featureKey: "person",
  description: DESCRIPTIONS[key],
}))
