-- REVIEW ONLY. Never run as a migration. Approval and an exact deployed-function
-- fingerprint are both still required. No permissions or suspension changes.
BEGIN;
DO $$ BEGIN RAISE EXCEPTION 'HP_PRODUCT_APPROVAL_REQUIRED_DO_NOT_EXECUTE'; END $$;

-- Proposed minimal edit, preserving the complete deployed RPC implementation.
-- The placeholder deliberately makes this draft non-executable even if the
-- first stop is accidentally removed. Obtain the SHA with read-only metadata.
DO $proposal$
DECLARE
  target oid := to_regprocedure('public.save_customer_site_content(uuid,text,jsonb,timestamptz)');
  original text;
  amended text;
  needle text := $needle$(p_content - ARRAY['basicInfo','photos','menus','topics'])$needle$;
  expected_sha text := 'UNCONFIRMED_DEPLOYED_FUNCTION_SHA256';
BEGIN
  IF target IS NULL THEN RAISE EXCEPTION 'HP_PRODUCT_RPC_NOT_FOUND'; END IF;
  SELECT pg_get_functiondef(target) INTO original;
  IF encode(sha256(convert_to(original,'UTF8')),'hex') <> expected_sha
    THEN RAISE EXCEPTION 'HP_PRODUCT_RPC_FINGERPRINT_MISMATCH'; END IF;
  IF (SELECT prosecdef FROM pg_proc WHERE oid=target) THEN
    RAISE EXCEPTION 'HP_PRODUCT_UNEXPECTED_SECURITY_DEFINER'; END IF;
  IF (length(original)-length(replace(original,needle,'')))/length(needle) <> 1
    THEN RAISE EXCEPTION 'HP_PRODUCT_UNEXPECTED_VALIDATION_BODY'; END IF;
  amended := replace(original,needle,
    $replacement$(p_content - ARRAY['basicInfo','photos','menus','topics','product'])$replacement$);
  -- Application validates full versioned structure. Retain a DB shape check too.
  amended := replace(amended,
    $check$OR (p_content - ARRAY['basicInfo','photos','menus','topics','product'])$check$,
    $check$OR (p_content ? 'product' AND (jsonb_typeof(p_content->'product') IS DISTINCT FROM 'object' OR p_content#>>'{product,version}' IS DISTINCT FROM '1'))
    OR (p_content - ARRAY['basicInfo','photos','menus','topics','product'])$check$);
  -- This draft does not yet change photo-reference inserts. That matching change,
  -- owner/ACL/body snapshots and post-audit must be reviewed before activation.
  -- No EXECUTE is present: a final approved package must be generated separately.
  IF amended=original THEN RAISE EXCEPTION 'HP_PRODUCT_NO_AMENDMENT'; END IF;
END
$proposal$;
ROLLBACK;
