-- Manual Preview-only rollback. Disable OPERATOR_DELTA_WRITES_ENABLED and deploy/verify
-- the existing RPC path BEFORE running. Not an automatic cleanup or data rollback.
-- No content/photo deletion. Existing save_operator_demo_v1 / SQL007 remain untouched.
begin;
drop function public.save_operator_demo_delta_v2(text,timestamptz,jsonb,jsonb);
drop function public.read_operator_save_v2(text);
drop function public.operator_photo_rows_v2(text,jsonb);
drop function public.operator_expand_images_v2(jsonb,jsonb,integer);
drop function public.operator_image_receipt_v2(jsonb,integer);
commit;
