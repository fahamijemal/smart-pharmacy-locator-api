-- ============================================================================
-- Smart Pharmacy Locator — Complete Database Schema
-- PostgreSQL 15 + PostGIS + Supabase Auth
-- Run this in the Supabase SQL Editor or via psql
-- ============================================================================

-- ─── Extensions ─────────────────────────────────────────────────────────────
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ─── Shared updated_at trigger function ─────────────────────────────────────
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- TABLE: users
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_id       UUID UNIQUE NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  email         TEXT UNIQUE NOT NULL,
  phone         TEXT UNIQUE,
  full_name     TEXT NOT NULL,
  avatar_url    TEXT,
  role          TEXT NOT NULL DEFAULT 'patient'
                CHECK (role IN ('patient', 'pharmacy_staff', 'admin')),
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  preferences   JSONB DEFAULT '{"notifications": true, "default_radius_km": 10}',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_users_auth_id ON public.users(auth_id);
CREATE INDEX IF NOT EXISTS idx_users_email   ON public.users(email);
CREATE INDEX IF NOT EXISTS idx_users_role    ON public.users(role);

CREATE TRIGGER trg_users_updated_at
  BEFORE UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================================================
-- TABLE: pharmacies
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.pharmacies (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id        UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  name            TEXT NOT NULL,
  slug            TEXT UNIQUE NOT NULL,
  address         TEXT NOT NULL,
  city            TEXT NOT NULL,
  state           TEXT,
  country         TEXT NOT NULL DEFAULT 'NG',
  latitude        DOUBLE PRECISION NOT NULL,
  longitude       DOUBLE PRECISION NOT NULL,
  location        GEOGRAPHY(POINT, 4326),
  phone           TEXT NOT NULL,
  email           TEXT,
  website         TEXT,
  operating_hours JSONB NOT NULL DEFAULT '{}',
  logo_url        TEXT,
  status          TEXT NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending','approved','suspended','rejected')),
  rejection_reason TEXT,
  approved_by     UUID REFERENCES public.users(id),
  approved_at     TIMESTAMPTZ,
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pharmacies_owner    ON public.pharmacies(owner_id);
CREATE INDEX IF NOT EXISTS idx_pharmacies_status   ON public.pharmacies(status);
CREATE INDEX IF NOT EXISTS idx_pharmacies_location ON public.pharmacies USING GIST(location);
CREATE INDEX IF NOT EXISTS idx_pharmacies_city     ON public.pharmacies(city);

-- Auto-compute PostGIS GEOGRAPHY point from lat/lng
CREATE OR REPLACE FUNCTION sync_pharmacy_location()
RETURNS TRIGGER AS $$
BEGIN
  NEW.location := ST_SetSRID(ST_MakePoint(NEW.longitude, NEW.latitude), 4326)::geography;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_pharmacy_location ON public.pharmacies;
CREATE TRIGGER trg_pharmacy_location
  BEFORE INSERT OR UPDATE OF latitude, longitude ON public.pharmacies
  FOR EACH ROW EXECUTE FUNCTION sync_pharmacy_location();

DROP TRIGGER IF EXISTS trg_pharmacies_updated_at ON public.pharmacies;
CREATE TRIGGER trg_pharmacies_updated_at
  BEFORE UPDATE ON public.pharmacies
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================================================
-- TABLE: medicine_categories
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.medicine_categories (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL UNIQUE,
  slug        TEXT NOT NULL UNIQUE,
  description TEXT,
  icon_url    TEXT,
  sort_order  INTEGER DEFAULT 0,
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_categories_slug ON public.medicine_categories(slug);

-- ============================================================================
-- TABLE: medicines
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.medicines (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name            TEXT NOT NULL UNIQUE,
  generic_name    TEXT,
  brand_names     TEXT[] DEFAULT '{}',
  category_id     UUID NOT NULL REFERENCES public.medicine_categories(id),
  description     TEXT,
  usage_info      TEXT,
  side_effects    TEXT,
  manufacturer    TEXT,
  dosage_form     TEXT,
  strength        TEXT,
  requires_rx     BOOLEAN DEFAULT FALSE,
  image_url       TEXT,
  nafdac_number   TEXT,
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  search_vector   TSVECTOR,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_medicines_fts  ON public.medicines USING GIN(search_vector);
CREATE INDEX IF NOT EXISTS idx_medicines_cat  ON public.medicines(category_id);
CREATE INDEX IF NOT EXISTS idx_medicines_name ON public.medicines(name text_pattern_ops);

-- Auto-update full-text search vector
CREATE OR REPLACE FUNCTION update_medicine_search_vector()
RETURNS TRIGGER AS $$
BEGIN
  NEW.search_vector :=
    setweight(to_tsvector('english', coalesce(NEW.name, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(NEW.generic_name, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(array_to_string(NEW.brand_names, ' '), '')), 'B') ||
    setweight(to_tsvector('english', coalesce(NEW.description, '')), 'C');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_medicine_search_vector ON public.medicines;
CREATE TRIGGER trg_medicine_search_vector
  BEFORE INSERT OR UPDATE ON public.medicines
  FOR EACH ROW EXECUTE FUNCTION update_medicine_search_vector();

DROP TRIGGER IF EXISTS trg_medicines_updated_at ON public.medicines;
CREATE TRIGGER trg_medicines_updated_at
  BEFORE UPDATE ON public.medicines
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================================================
-- TABLE: inventory
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.inventory (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pharmacy_id         UUID NOT NULL REFERENCES public.pharmacies(id) ON DELETE CASCADE,
  medicine_id         UUID NOT NULL REFERENCES public.medicines(id) ON DELETE RESTRICT,
  price               NUMERIC(12, 2) NOT NULL CHECK (price >= 0),
  previous_price      NUMERIC(12, 2),
  currency            TEXT NOT NULL DEFAULT 'NGN',
  stock_quantity      INTEGER NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
  in_stock            BOOLEAN NOT NULL DEFAULT FALSE,
  low_stock_threshold INTEGER DEFAULT 10,
  updated_by          UUID REFERENCES public.users(id),
  last_updated        TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(pharmacy_id, medicine_id)
);

CREATE INDEX IF NOT EXISTS idx_inventory_pharmacy ON public.inventory(pharmacy_id);
CREATE INDEX IF NOT EXISTS idx_inventory_medicine ON public.inventory(medicine_id);
CREATE INDEX IF NOT EXISTS idx_inventory_in_stock ON public.inventory(in_stock);
CREATE INDEX IF NOT EXISTS idx_inventory_price    ON public.inventory(price);

-- Auto-sync in_stock flag and store previous_price
CREATE OR REPLACE FUNCTION sync_inventory_stock_status()
RETURNS TRIGGER AS $$
BEGIN
  NEW.in_stock := NEW.stock_quantity > 0;
  IF OLD IS NOT NULL AND OLD.price IS DISTINCT FROM NEW.price THEN
    NEW.previous_price := OLD.price;
  END IF;
  NEW.last_updated := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_inventory_sync ON public.inventory;
CREATE TRIGGER trg_inventory_sync
  BEFORE INSERT OR UPDATE ON public.inventory
  FOR EACH ROW EXECUTE FUNCTION sync_inventory_stock_status();

-- ============================================================================
-- TABLE: watchlist
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.watchlist (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id               UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  medicine_id           UUID NOT NULL REFERENCES public.medicines(id) ON DELETE CASCADE,
  pharmacy_id           UUID REFERENCES public.pharmacies(id) ON DELETE CASCADE,
  notify_price_change   BOOLEAN DEFAULT TRUE,
  notify_back_in_stock  BOOLEAN DEFAULT TRUE,
  target_price          NUMERIC(12, 2),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(user_id, medicine_id, pharmacy_id)
);

CREATE INDEX IF NOT EXISTS idx_watchlist_user     ON public.watchlist(user_id);
CREATE INDEX IF NOT EXISTS idx_watchlist_medicine ON public.watchlist(medicine_id);

-- ============================================================================
-- TABLE: notifications
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.notifications (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  type       TEXT NOT NULL
             CHECK (type IN ('price_drop','back_in_stock','price_increase',
                             'pharmacy_approved','pharmacy_rejected','system')),
  title      TEXT NOT NULL,
  body       TEXT NOT NULL,
  data       JSONB DEFAULT '{}',
  is_read    BOOLEAN NOT NULL DEFAULT FALSE,
  read_at    TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user   ON public.notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_unread ON public.notifications(user_id) WHERE is_read = FALSE;
CREATE INDEX IF NOT EXISTS idx_notifications_type   ON public.notifications(type);

-- ============================================================================
-- TABLE: search_history
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.search_history (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  query        TEXT NOT NULL,
  result_count INTEGER,
  filters      JSONB DEFAULT '{}',
  searched_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_search_history_user ON public.search_history(user_id);

-- ============================================================================
-- FUNCTION: find_pharmacies_with_medicine (PostGIS geo+price search)
-- ============================================================================
CREATE OR REPLACE FUNCTION find_pharmacies_with_medicine(
  p_medicine_id UUID,
  p_user_lat    DOUBLE PRECISION,
  p_user_lng    DOUBLE PRECISION,
  p_radius_km   DOUBLE PRECISION DEFAULT 10,
  p_sort_by     TEXT DEFAULT 'distance',
  p_limit       INTEGER DEFAULT 20,
  p_offset      INTEGER DEFAULT 0
)
RETURNS TABLE (
  pharmacy_id     UUID,
  pharmacy_name   TEXT,
  address         TEXT,
  latitude        DOUBLE PRECISION,
  longitude       DOUBLE PRECISION,
  phone           TEXT,
  operating_hours JSONB,
  logo_url        TEXT,
  price           NUMERIC,
  currency        TEXT,
  previous_price  NUMERIC,
  stock_quantity  INTEGER,
  in_stock        BOOLEAN,
  last_updated    TIMESTAMPTZ,
  distance_km     DOUBLE PRECISION,
  is_cheapest     BOOLEAN
)
LANGUAGE sql STABLE AS $$
  WITH results AS (
    SELECT
      ph.id            AS pharmacy_id,
      ph.name          AS pharmacy_name,
      ph.address,
      ph.latitude,
      ph.longitude,
      ph.phone,
      ph.operating_hours,
      ph.logo_url,
      inv.price,
      inv.currency,
      inv.previous_price,
      inv.stock_quantity,
      inv.in_stock,
      inv.last_updated,
      ROUND(CAST(
        ST_Distance(
          ph.location,
          ST_SetSRID(ST_MakePoint(p_user_lng, p_user_lat), 4326)::geography
        ) / 1000 AS NUMERIC
      ), 2)::DOUBLE PRECISION AS distance_km
    FROM public.inventory inv
    JOIN public.pharmacies ph ON ph.id = inv.pharmacy_id
    WHERE
      inv.medicine_id = p_medicine_id
      AND ph.status = 'approved'
      AND ph.is_active = TRUE
      AND ST_DWithin(
        ph.location,
        ST_SetSRID(ST_MakePoint(p_user_lng, p_user_lat), 4326)::geography,
        p_radius_km * 1000
      )
  ),
  min_price AS (
    SELECT MIN(price) AS min_p FROM results WHERE in_stock = TRUE
  )
  SELECT
    r.pharmacy_id, r.pharmacy_name, r.address, r.latitude, r.longitude,
    r.phone, r.operating_hours, r.logo_url, r.price, r.currency,
    r.previous_price, r.stock_quantity, r.in_stock, r.last_updated,
    r.distance_km,
    (r.in_stock AND r.price = m.min_p) AS is_cheapest
  FROM results r
  CROSS JOIN min_price m
  ORDER BY
    CASE p_sort_by
      WHEN 'price'      THEN r.price
      WHEN 'price_desc' THEN (999999 - r.price)
      ELSE r.distance_km
    END
  LIMIT p_limit OFFSET p_offset;
$$;

-- ============================================================================
-- FUNCTION: notify_inventory_watchers (fires on inventory price/stock change)
-- ============================================================================
CREATE OR REPLACE FUNCTION notify_inventory_watchers()
RETURNS TRIGGER AS $$
DECLARE
  watcher     RECORD;
  notif_type  TEXT;
  notif_title TEXT;
  notif_body  TEXT;
BEGIN
  -- ── Back in stock ────────────────────────────────────────────────────────
  IF OLD.in_stock = FALSE AND NEW.in_stock = TRUE THEN
    notif_type  := 'back_in_stock';
    notif_title := 'Medicine Back In Stock';
    notif_body  := format('Your watchlisted medicine is now available at %s',
      (SELECT name FROM public.pharmacies WHERE id = NEW.pharmacy_id));

    FOR watcher IN
      SELECT user_id FROM public.watchlist
      WHERE medicine_id = NEW.medicine_id
        AND notify_back_in_stock = TRUE
        AND (pharmacy_id IS NULL OR pharmacy_id = NEW.pharmacy_id)
    LOOP
      INSERT INTO public.notifications(user_id, type, title, body, data)
      VALUES (
        watcher.user_id, notif_type, notif_title, notif_body,
        jsonb_build_object('medicine_id', NEW.medicine_id, 'pharmacy_id', NEW.pharmacy_id)
      );
    END LOOP;
  END IF;

  -- ── Price drop ────────────────────────────────────────────────────────────
  IF OLD.price IS DISTINCT FROM NEW.price AND NEW.price < OLD.price THEN
    FOR watcher IN
      SELECT user_id, target_price FROM public.watchlist
      WHERE medicine_id = NEW.medicine_id
        AND notify_price_change = TRUE
        AND (pharmacy_id IS NULL OR pharmacy_id = NEW.pharmacy_id)
        AND (target_price IS NULL OR NEW.price <= target_price)
    LOOP
      INSERT INTO public.notifications(user_id, type, title, body, data)
      VALUES (
        watcher.user_id, 'price_drop', 'Price Dropped!',
        format('Price reduced from ₦%s to ₦%s', OLD.price, NEW.price),
        jsonb_build_object(
          'medicine_id', NEW.medicine_id,
          'pharmacy_id', NEW.pharmacy_id,
          'old_price',   OLD.price,
          'new_price',   NEW.price
        )
      );
    END LOOP;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_notify_watchers ON public.inventory;
CREATE TRIGGER trg_notify_watchers
  AFTER UPDATE ON public.inventory
  FOR EACH ROW EXECUTE FUNCTION notify_inventory_watchers();

-- ============================================================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================================================

-- Enable RLS on all user-facing tables
ALTER TABLE public.users         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pharmacies    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.medicines     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.watchlist     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.search_history ENABLE ROW LEVEL SECURITY;

-- ── users ────────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS users_self_select ON public.users;
CREATE POLICY users_self_select ON public.users
  FOR SELECT USING (auth.uid() = auth_id);

DROP POLICY IF EXISTS users_self_insert ON public.users;
CREATE POLICY users_self_insert ON public.users
  FOR INSERT WITH CHECK (
    auth.uid() = auth_id
    OR auth.role() = 'service_role'
  );

DROP POLICY IF EXISTS users_self_update ON public.users;
CREATE POLICY users_self_update ON public.users
  FOR UPDATE USING (auth.uid() = auth_id);

DROP POLICY IF EXISTS users_admin_all ON public.users;

-- Avoid recursive RLS checks by using a SECURITY DEFINER helper
CREATE OR REPLACE FUNCTION public.is_current_user_admin()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.users u
    WHERE u.auth_id = auth.uid()
      AND u.role = 'admin'
  );
$$;

CREATE POLICY users_admin_all ON public.users
  FOR ALL USING (
    public.is_current_user_admin()
  );

-- ── pharmacies ───────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS pharmacies_public_read ON public.pharmacies;
CREATE POLICY pharmacies_public_read ON public.pharmacies
  FOR SELECT USING (status = 'approved' AND is_active = TRUE);

DROP POLICY IF EXISTS pharmacies_owner_manage ON public.pharmacies;
CREATE POLICY pharmacies_owner_manage ON public.pharmacies
  FOR ALL USING (
    owner_id = (SELECT id FROM public.users WHERE auth_id = auth.uid())
  );

DROP POLICY IF EXISTS pharmacies_admin_all ON public.pharmacies;
CREATE POLICY pharmacies_admin_all ON public.pharmacies
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public.users WHERE auth_id = auth.uid() AND role = 'admin')
  );

-- ── medicines ────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS medicines_read_active ON public.medicines;
CREATE POLICY medicines_read_active ON public.medicines
  FOR SELECT USING (is_active = TRUE);

DROP POLICY IF EXISTS medicines_admin_all ON public.medicines;
CREATE POLICY medicines_admin_all ON public.medicines
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public.users WHERE auth_id = auth.uid() AND role = 'admin')
  );

-- ── inventory ────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS inventory_read_all ON public.inventory;
CREATE POLICY inventory_read_all ON public.inventory
  FOR SELECT USING (auth.role() = 'authenticated');

DROP POLICY IF EXISTS inventory_staff_write ON public.inventory;
CREATE POLICY inventory_staff_write ON public.inventory
  FOR ALL USING (
    pharmacy_id IN (
      SELECT id FROM public.pharmacies
      WHERE owner_id = (SELECT id FROM public.users WHERE auth_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS inventory_admin_all ON public.inventory;
CREATE POLICY inventory_admin_all ON public.inventory
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public.users WHERE auth_id = auth.uid() AND role = 'admin')
  );

-- ── watchlist ────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS watchlist_owner ON public.watchlist;
CREATE POLICY watchlist_owner ON public.watchlist
  FOR ALL USING (
    user_id = (SELECT id FROM public.users WHERE auth_id = auth.uid())
  );

-- ── notifications ────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS notif_owner ON public.notifications;
CREATE POLICY notif_owner ON public.notifications
  FOR ALL USING (
    user_id = (SELECT id FROM public.users WHERE auth_id = auth.uid())
  );

-- ── search_history ───────────────────────────────────────────────────────────
DROP POLICY IF EXISTS search_history_owner ON public.search_history;
CREATE POLICY search_history_owner ON public.search_history
  FOR ALL USING (
    user_id = (SELECT id FROM public.users WHERE auth_id = auth.uid())
  );

-- ============================================================================
-- SEED: medicine_categories
-- ============================================================================
INSERT INTO public.medicine_categories (name, slug, description, sort_order) VALUES
  ('Antibiotics',        'antibiotics',         'Medicines that fight bacterial infections',             1),
  ('Analgesics',         'analgesics',          'Pain relief medicines',                                 2),
  ('Antimalaria',        'antimalaria',         'Medicines for malaria treatment and prevention',        3),
  ('Vitamins & Supplements', 'vitamins-supplements', 'Nutritional supplements and vitamins',            4),
  ('Cardiovascular',     'cardiovascular',      'Heart and blood pressure medications',                  5),
  ('Diabetes',           'diabetes',            'Insulin and diabetes management drugs',                 6),
  ('Gastrointestinal',   'gastrointestinal',    'Digestive system medications',                          7),
  ('Respiratory',        'respiratory',         'Asthma, cough, and respiratory medications',            8),
  ('Dermatology',        'dermatology',         'Skin creams, ointments, and treatments',                9),
  ('Ophthalmology',      'ophthalmology',       'Eye drops and eye care',                               10)
ON CONFLICT (slug) DO NOTHING;
