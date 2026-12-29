-- Seven confirmed public course departments. Only insert unambiguous missing rows.
-- Existing records, names, codes, active flags, appointments and relations are never changed.
-- AI healthcare is marked inactive because the public course is effective next year.
-- Existing codes are explicit/visible by default and are not changed.
ALTER TABLE "academic_departments" ADD COLUMN IF NOT EXISTS "codeGenerated" BOOLEAN NOT NULL DEFAULT false, ADD COLUMN IF NOT EXISTS "revision" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "academic_programmes" ADD COLUMN IF NOT EXISTS "codeGenerated" BOOLEAN NOT NULL DEFAULT false, ADD COLUMN IF NOT EXISTS "revision" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "academic_levels" ADD COLUMN IF NOT EXISTS "codeGenerated" BOOLEAN NOT NULL DEFAULT false, ADD COLUMN IF NOT EXISTS "revision" INTEGER NOT NULL DEFAULT 0;

DO $$
DECLARE
  candidate RECORD;
  generated_code TEXT;
  inserted INTEGER;
  auto_code BOOLEAN;
  attempts INTEGER;
BEGIN
  LOCK TABLE "academic_departments" IN SHARE ROW EXCLUSIVE MODE;
  FOR candidate IN SELECT * FROM (VALUES
    ('Community Health Science', true, 'CHEW', ARRAY['community health science', 'community health', 'community health sciences', 'community health extension worker', 'community health extension workers', 'community health extension workers chew nd', 'community health extension workers chew', 'chew', 'chs']::TEXT[]),
    ('Pharmacy Department', true, NULL::TEXT, ARRAY['pharmacy', 'pharmacy technician', 'pharmacy technician nd', 'pharmacy technology', 'pharmacy tech', 'pharm']::TEXT[]),
    ('Medical Laboratory Science', true, 'MLT', ARRAY['medical laboratory science', 'medical laboratory sciences', 'medical laboratory technology', 'medical laboratory technician', 'medical laboratory technician mlt', 'medical laboratory technician mlt nd', 'medical laboratory technician nd', 'medical lab science', 'medical lab technology', 'mlt', 'mls']::TEXT[]),
    ('Health Information Management', true, 'HIM', ARRAY['health information management', 'health information management him', 'health information management him nd', 'health information management nd', 'him']::TEXT[]),
    ('Public Health Science', true, NULL::TEXT, ARRAY['public health science', 'public health', 'public health sciences', 'public health science nd']::TEXT[]),
    ('Health Promotion Science', true, NULL::TEXT, ARRAY['health promotion science', 'health promotion', 'health promotion sciences', 'health promotion science nd']::TEXT[]),
    ('Artificial Intelligence in Healthcare System Management', false, NULL::TEXT, ARRAY['artificial intelligence in healthcare system management', 'artificial intelligence in healthcare systems management', 'ai in healthcare system management', 'ai in healthcare systems management', 'artificial intelligence in healthcare', 'ai healthcare']::TEXT[])
  ) AS defaults(name, active, preferred_code, aliases)
  LOOP
    IF EXISTS (
      WITH keys AS (
        SELECT trim(regexp_replace(regexp_replace(
          trim(regexp_replace(lower(normalize("name", NFKC)), '[^[:alnum:]]+', ' ', 'g')),
          '^(department|dept) of +', ''), ' +(department|dept)$', '')) AS key
        FROM "academic_departments"
      )
      SELECT 1 FROM keys
      CROSS JOIN LATERAL unnest(candidate.aliases) AS alias
      WHERE keys.key <> '' AND (
        keys.key = alias
        OR string_to_array(keys.key, ' ') <@ string_to_array(alias, ' ')
        OR string_to_array(alias, ' ') <@ string_to_array(keys.key, ' ')
        OR (
          cardinality(string_to_array(alias, ' ')) > 1 AND
          keys.key = (SELECT string_agg(left(token,1),'') FROM unnest(string_to_array(alias,' ')) AS token)
        )
        OR (
          cardinality(string_to_array(keys.key, ' ')) > 1 AND
          alias = (SELECT string_agg(left(token,1),'') FROM unnest(string_to_array(keys.key,' ')) AS token)
        )
      )
    ) THEN
      RAISE NOTICE 'Department default % already exists or has a similar name; existing records retained for review', candidate.name;
      CONTINUE;
    END IF;
    attempts := 0;
    LOOP
      attempts := attempts + 1;
      auto_code := candidate.preferred_code IS NULL OR EXISTS (SELECT 1 FROM "academic_departments" WHERE upper("code")=candidate.preferred_code);
      generated_code := CASE WHEN auto_code THEN 'DEP-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,24)) ELSE candidate.preferred_code END;
      INSERT INTO "academic_departments" ("id","code","name","isActive","codeGenerated")
      VALUES (gen_random_uuid()::text, generated_code, candidate.name, candidate.active, auto_code)
      ON CONFLICT DO NOTHING;
      GET DIAGNOSTICS inserted = ROW_COUNT;
      IF inserted = 1 THEN EXIT; END IF;
      IF attempts >= 5 THEN RAISE EXCEPTION 'Unable to allocate a unique default department identifier'; END IF;
    END LOOP;
  END LOOP;
END $$;
