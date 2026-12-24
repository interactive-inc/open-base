-- 人事発令に、発令した人が指定した内容をそのまま残す。この列を足す前の発令と、入力の無い発令は null のままにする。
ALTER TABLE company_personnel_actions ADD COLUMN input TEXT
  CONSTRAINT company_personnel_actions_input CHECK (input IS NULL OR json_valid(input));
