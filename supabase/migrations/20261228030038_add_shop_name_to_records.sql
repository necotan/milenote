-- 給油所や整備工場などの店名を、メモと分けて持てるようにする。上限は IC 名と同じく、通常利用では到達しない値
ALTER TABLE "public"."records"
  ADD COLUMN "shop_name" text,
  ADD CONSTRAINT "records_shop_name_length" CHECK (char_length("shop_name") <= 100);
