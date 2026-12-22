/**
 * 配備が内容の検査を構成しないと明示する設定の名前。値が "true" のときだけ、検査器の無い配備で
 * 預かった添付を unscanned として取り出しと紐付けを許す。未設定、空、"false" は検査を求め、
 * 検査器が無ければ添付は pending のまま取り出せない。それ以外の値は設定の誤りとして預かりを拒否する。
 */
export const ATTACHMENT_SCAN_NOT_CONFIGURED_SETTING = "ATTACHMENT_SCAN_NOT_CONFIGURED"

/** 検査器が返す理由の符号の上限。検査器の内部の文言や検出名をそのまま残さない。 */
export const ATTACHMENT_SCAN_REASON_CODE_PATTERN = /^[a-z0-9_.-]{1,64}$/
