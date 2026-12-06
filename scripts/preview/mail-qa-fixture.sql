-- Apply only after verifying the dedicated protected Preview and its database.
BEGIN;
INSERT INTO public.demo_sites (
  id, store_id, store_name, store_slug, business_type, template_id,
  template_type, sales_status, site_contract_status, publish_status,
  created_at, last_updated_at
) VALUES (
  'synthetic-mail-qa-20261205', 'synthetic-mail-qa-20261205', '架空メール検証店舗',
  'synthetic-mail-qa-20261205', 'cafe', 'cafe', 'cafe',
  'not_approached', 'demo', 'draft', CURRENT_DATE, CURRENT_DATE
) ON CONFLICT (id) DO NOTHING;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.demo_sites
    WHERE id = 'synthetic-mail-qa-20261205' AND store_id = id AND store_slug = id
      AND store_name = '架空メール検証店舗' AND customer_id IS NULL
      AND site_contract_status = 'demo' AND publish_status = 'draft'
  ) THEN
    RAISE EXCEPTION 'MAIL_PREVIEW_FIXTURE_CONFLICT';
  END IF;
END $$;
COMMIT;
