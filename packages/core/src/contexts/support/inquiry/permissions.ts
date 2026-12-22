export const INQUIRY_PERMISSION_KEYS = [
  "inquiry:read",
  "inquiry:write",
  "inquiry:link",
  "inquiry:harassment",
  "inquiry:escalated:read",
  "inquiry:disclose",
  "inquiry:erase",
] as const

const DESCRIPTIONS: Readonly<Record<(typeof INQUIRY_PERMISSION_KEYS)[number], string>> = {
  "inquiry:read":
    "問い合わせと対応の経過を参照する。引き上げたカスタマーハラスメントの事案は含まない",
  "inquiry:write": "問い合わせを受け付け、担当者と状態を変え、対応の経過を追記し訂正する",
  "inquiry:link":
    "台帳にいない相手を社外の人物か組織に結び付ける提案、確定、却下、取り下げを記録する",
  "inquiry:harassment": "カスタマーハラスメントの申し出と、指定したロールへの引き上げを記録する",
  "inquiry:escalated:read": "引き上げたカスタマーハラスメントの事案の問い合わせを参照する",
  "inquiry:disclose":
    "本人の開示の求めに応じて、人物ごとに問い合わせと経過を検索し書き出す。書き出しを監査に残す",
  "inquiry:erase": "保存期間を過ぎた問い合わせと、個人番号が紛れ込んだ問い合わせの内容を消去する",
}

export const INQUIRY_PERMISSION_ENTRIES = INQUIRY_PERMISSION_KEYS.map((key) => ({
  key,
  category: "inquiry",
  featureKey: "inquiry",
  description: DESCRIPTIONS[key],
}))
