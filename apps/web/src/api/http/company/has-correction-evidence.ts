type Props = Readonly<{
  corrections?: ReadonlyArray<unknown>
  evidenceReferences?: ReadonlyArray<unknown>
}>

/** 訂正には、それを裏付ける資料の参照を一つ以上求める。訂正の無い変更には求めない。 */
export function hasCorrectionEvidence(props: Props): boolean {
  return !props.corrections?.length || (props.evidenceReferences?.length ?? 0) > 0
}
