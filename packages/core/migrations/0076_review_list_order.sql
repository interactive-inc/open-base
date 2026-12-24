-- 評価の一覧は、更新や作成の新しい順、同じ時刻なら識別子の順に並べる。索引に識別子が無いか、索引そのものが無いと、
-- 一ページのために対象の行を全て読んで並べ直す。並びと同じ索引を、評価票の全体、
-- 期間ごと、本人ごとの一覧と、期間の一覧に置く。
CREATE INDEX review_sheets_updated ON review_sheets (updated_at DESC, id);
--> statement-breakpoint
CREATE INDEX review_sheets_cycle_updated ON review_sheets (cycle_id, updated_at DESC, id);
--> statement-breakpoint
DROP INDEX review_sheets_owner;
--> statement-breakpoint
CREATE INDEX review_sheets_owner ON review_sheets (owner_account_id, updated_at DESC, id);
--> statement-breakpoint
CREATE INDEX review_cycles_created ON review_cycles (created_at DESC, id);
