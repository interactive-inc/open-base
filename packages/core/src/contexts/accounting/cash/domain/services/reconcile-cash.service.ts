type Balance = Readonly<{ id: string; revision: number; balance_on: string; amount_minor: number }>

type Props = Readonly<{
  /** 同じ口座の、日付の順に並んだ残高。 */
  balances: readonly Balance[]
  movements: readonly Readonly<{ moved_on: string; amount_minor: number }>[]
}>

/**
 * 隣り合う二つの残高の差を、その間の入出金の合計と比べる。残高は一日の終わりの額なので、前の残高の日の入出金は数えず、
 * 後の残高の日の入出金は数える。合わない額は、書き漏れか誤りの大きさとして返し、どちらも直さない。
 */
export class ReconcileCashService {
  execute(props: Props) {
    return props.balances.slice(1).map((to, index) => {
      const from = props.balances[index]!

      const between = props.movements.filter(
        (movement) => movement.moved_on > from.balance_on && movement.moved_on <= to.balance_on,
      )

      const moved = between.reduce((sum, movement) => sum + movement.amount_minor, 0)
      const difference = to.amount_minor - from.amount_minor - moved

      return {
        from,
        to,
        movements: between.length,
        movements_minor: moved,
        difference_minor: difference,
        status: difference === 0 ? ("matched" as const) : ("review" as const),
      }
    })
  }
}
