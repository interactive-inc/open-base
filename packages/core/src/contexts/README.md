# 業務の並びとimportの規則

業務は下から上へ一列に並べる。上の業務は、下の業務の公開したクラスをimportしてよい。下の業務は、上の業務を知らない。

```text
複合   app/collection
  ↑
記録   chat、support、compliance、governance、safety、talent、knowledge、attendance
  ↑
会計   accounting   tax → journal → budget、fixed-asset、expense、invoice
  ↑                 billing → invoice、revenue、payment-request
資産   asset        equipment → booking、契約 → license、vehicle
  ↑
仕事   work         project → plan
  ↑
商い   commerce     opportunity → quotation → order、opportunity → target
  ↑                 contract → purchase、inventory
  ↑                 activity、signature
集客   marketing    lead、campaign
  ↑
土台   external     organization、person → affiliation → contact、counterparty
                    bank-account、credit-limit、screening
       catalog、goal
  ↑
会社   company
  ↑
基盤   system
```

図の中の矢印は、先に書いた業務を後の業務が使うことを表す。使ってよい相手の一覧は `scripts/web/check-domain-boundaries.ts` の表が正本で、分類の全体ではなく業務ごとに登録する。図で下にあっても、登録の無い業務は使えない。

## ほかの業務に確かめる

ユースケースは照会を呼ばない。確かめることは入口（`apps/web/src/routes`）が先に読み、答えだけを `Props` で渡す。相手が下の業務でも上の業務でも同じにする。

```ts
// 入口
isAllocated: await new IsOrderAllocated(context).execute({ id: command.id })

// ユースケース
if (props.isAllocated) {
  return new ConflictError("order_allocated")
}
```

- ユースケースは、`interface` のクラスも型もimportしない。`Deps` に並べるのは、自分の業務の Repository と Adapter にする。
- `Props` の項目は必須にする。渡し忘れると型検査で止まる。
- 記録に写す値が要るときは、必要な項目だけの型を `Props` に書く。相手の型を借りない。
- 保存済みの版を読まないと何を確かめるか決まらないときだけ、自分の業務の `infrastructure/adapters` で必要な分を読む。Adapterは下の業務の `interface` を呼んでよい。
- Systemの承認は、入口が `ReadSystemApprovalEvidence` で申請と判断を読み、読めない失敗も値のまま `Props` で渡す。ユースケースは保存済みの版を読んだ後に `ApprovedSubmission` で確かめる。再送は承認を読めないときも保存済みの版を返せる。
- 監査やアカウントの作成のように、ほかの業務の文を同じバッチで保存するときは、自分の業務の `infrastructure` が組み合わせる。
- 一覧をほかの業務の記録の有無で絞るときは、読んでから落とさない。相手の `interface/queries` が識別子を選ぶ副問い合わせを返し、入口が自分の業務のRepositoryの一覧に渡す。頁の大きさと続きの印を変えずに絞れる（組織の一覧の `external.organizations.ts` が例）。
- SystemとCompanyにも例外は無い。`scripts/web/check-domain-boundaries.ts` が検査する。

## 公開する

- ほかの業務や入口に見せる本体は `interface/queries` と `interface/operations` に置く。相手の Repository、Entity、表は使わない。必要な操作が無ければ、相手の `interface` にクラスを足す。
- 自分の業務の中だけで使う部品は `interface` に置かない。計算と規則は `domain/values` か `domain/services`、DBや外部を使うものは `infrastructure` に置く。
- 別の層のクラスに名前を付け直すだけのファイルは作らない。Repositoryの一部だけを見せるときは、`ReadSystemProcedure` のように用途を名前にしたクラスを書く。SystemとCompanyも同じにする。
- 使う側に `interface` や `ports` を作らない。一つしか実装の無い型を挟むと、読む人が実装を探すことになる。

## 確認の書き方

- 真偽を返す照会は `Is`、`Are`、`Has` で始める。値を返す照会は `Read` で始める。
- 保存の前に `if` で確かめ、理由ごとのエラーを返す。保存と同時に確かめるものは `.docs/decisions/016-check-with-if-before-save.md` に限る。
- 相手の業務が無効か、読む権限が無いときの403は、入口がユースケースを呼ぶ前に返す。

## 業務を足すとき

使う相手が全て下に来る位置を探し、表に登録する。置ける位置が無ければ、業務の分け方が誤っている。参照の片方を真偽の受け渡しに替えるか、共通の事実を下の業務へ移す。分類ごとの `core` や `shared` は作らない。
