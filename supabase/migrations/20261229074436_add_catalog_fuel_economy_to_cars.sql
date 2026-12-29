-- 燃費の計算で、給油の記録漏れなどによる外れ値を見分ける目安にする（lib/fuelEconomy.ts）
-- 国内のEVのカタログは Wh/km 表記なので、換算せず入力された値のまま持つ
ALTER TABLE "public"."cars"
  ADD COLUMN "catalog_fuel_economy" numeric,
  ADD CONSTRAINT "cars_catalog_fuel_economy_positive" CHECK ("catalog_fuel_economy" > 0);

COMMENT ON COLUMN "public"."cars"."catalog_fuel_economy" IS 'カタログ燃費（単位は fuel_type で決まる。ev は Wh/km、hydrogen は km/kg、それ以外は km/L）';
