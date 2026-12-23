/** 要求の処理の中で扱った統制。外部の入力値ではなく、処理だけが記録する。承認は、使えない申請をユースケースが拒否する。 */
type RequestControl = "step_up" | "approval"

const satisfied = new WeakMap<object, Set<RequestControl>>()

/**
 * 要求ごとの統制の記録。再認証を消費した処理と、承認の申請を読めた入口が `mark` し、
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
