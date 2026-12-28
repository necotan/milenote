-- 車検の記録がない車（購入直後など）でも車検のアラートを出せるように、車両にも車検満了日を持たせる
ALTER TABLE "public"."cars"
  ADD COLUMN "inspection_expiry_date" date;

COMMENT ON COLUMN "public"."cars"."inspection_expiry_date" IS '車検満了日（車検の記録の満了日と比べ、遅いほうをアラートの期日に使う）';
