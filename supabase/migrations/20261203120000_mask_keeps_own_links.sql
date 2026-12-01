-- MIYASHI's own links (order, booking, ticket…) contain long ids whose digits looked like phone
-- numbers: the link was broken and the sender counted as sharing contact details. They are now
-- set aside before masking and put back afterwards.
CREATE OR REPLACE FUNCTION public.mask_contacts(p_text text, OUT masked text, OUT hits int)
LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE t text := p_text; before text; urls text[]; i int;
BEGIN
  hits := 0;
  IF t IS NULL OR t = '' THEN masked := t; RETURN; END IF;
  SELECT array_agg(m[1]) INTO urls
  FROM regexp_matches(t, '(https://(?:miyashiafrica-hub\.vercel\.app|(?:www\.)?miyashi\.africa)/[^\s]*)', 'g') m;
  FOR i IN 1..COALESCE(array_length(urls, 1), 0) LOOP
    t := replace(t, urls[i], '⟦L' || chr(64 + i) || '⟧');
  END LOOP;
  -- e-mails (the platform's own addresses stay)
  before := t;
  t := regexp_replace(t, '[A-Za-z0-9._%+-]+@(?!miyashi\.africa)[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '[coordonnées masquées]', 'g');
  IF t <> before THEN hits := hits + 1; END IF;
  -- messaging apps and social profiles
  before := t;
  t := regexp_replace(t, '(https?://)?(www\.)?(wa\.me|api\.whatsapp\.com|chat\.whatsapp\.com|t\.me|telegram\.me|m\.me|fb\.me|facebook\.com|instagram\.com|tiktok\.com|snapchat\.com|signal\.me)\S*', '[lien masqué]', 'gi');
  IF t <> before THEN hits := hits + 1; END IF;
  -- phone numbers: 8 digits or more, with spaces, dots, dashes or a leading +, not followed by a currency
  before := t;
  t := regexp_replace(t, '(\+|00)?[0-9][0-9 .()-]{6,}[0-9](?![0-9 ]*(f\M|fcfa|cfa|xof|francs?|%|km|kg))', '[numéro masqué]', 'gi');
  IF t <> before THEN hits := hits + 1; END IF;
  -- "whatsapp me", "appelle-moi au", spelled-out app names asking to leave the platform
  IF t ~* '\m(whats ?app|wats ?ap|telegram|signal|imo)\M' AND t ~* '\m(écris|ecris|contacte|appelle|ajoute|joins|numéro|numero|mon\s+num)' THEN hits := hits + 1; END IF;
  FOR i IN 1..COALESCE(array_length(urls, 1), 0) LOOP
    t := replace(t, '⟦L' || chr(64 + i) || '⟧', urls[i]);
  END LOOP;
  masked := t;
END $$;
