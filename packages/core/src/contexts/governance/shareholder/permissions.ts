export const SHAREHOLDER_PERMISSION_KEYS = [
  "shareholder:read",
  "shareholder:personal:read",
  "shareholder:write",
  "shareholder:link",
  "shareholder:movement",
  "shareholder:inspection",
] as const

const DESCRIPTIONS: Readonly<Record<(typeof SHAREHOLDER_PERMISSION_KEYS)[number], string>> = {
  "shareholder:read":
    "株式の種類、株主名簿の記載の識別子と持株、異動、ある日の名簿、閲覧と謄写の請求を参照する。個人の株主の氏名と住所は返さず、読んだ識別子と版を監査に残す",
  "shareholder:personal:read":
    "個人の株主の氏名と住所、結び付けた社外の人物、閲覧と謄写の請求者の名前を参照する。読んだ識別子と版を監査に残す",
  "shareholder:write": "株式の種類と発行済みの総数、株主名簿の記載を登録して版を足す",
  "shareholder:link":
    "株主名簿の記載を、確かめた根拠とともに社外の人物か組織に結び付ける。人が本人のセッションで行う",
  "shareholder:movement":
    "譲渡、発行、消却、分割、併合などの異動を根拠の書類とともに記録する。人が本人のセッションで行う",
  "shareholder:inspection":
    "株主名簿の閲覧と謄写の請求と、応じたか拒んだかを記録する。拒んだ記録は人が本人のセッションで行う",
}

export const SHAREHOLDER_PERMISSION_ENTRIES = SHAREHOLDER_PERMISSION_KEYS.map((key) => ({
  key,
  category: "shareholder",
  featureKey: "shareholder",
  description: DESCRIPTIONS[key],
}))
