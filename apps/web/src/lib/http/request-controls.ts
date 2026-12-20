/** 要求の処理の中で実際に満たした統制。外部の入力値ではなく、検証した処理だけが記録する。 */
export type RequestControl = "step_up" | "approval"

const satisfied = new WeakMap<object, Set<RequestControl>>()

/**
 * 要求ごとの統制の記録。再認証の消費や承認の照合が成功した処理が `mark` し、
 * 操作の入口が二重の消費を避け、記録に残す値として `has` で読む。要求の Context をキーにするため、
 * 要求が終われば記録も消える。
 */
export const requestControls = Object.freeze({
  mark(context: object, control: RequestControl) {
    const controls = satisfied.get(context) ?? new Set<RequestControl>()
    controls.add(control)
    satisfied.set(context, controls)
  },
  has(context: object, control: RequestControl) {
    return satisfied.get(context)?.has(control) === true
  },
})
