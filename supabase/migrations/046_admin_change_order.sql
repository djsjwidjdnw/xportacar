-- =====================================================================
-- 046_admin_change_order.sql — admins change a locked order from the admin
-- order page, re-priced by the database (asked by Chase, 2026-12-15).
--
-- Since 045 the buyer can no longer change an order once payment is declared.
-- An admin could only change it in the database by hand and had to keep the
-- amounts consistent themselves (docs/audit/APP_TEST_2026-12.md, open items).
-- Now:
--   1. public.price_order() holds the pricing that finalize_my_invoice() had
--      inline (032, city spellings 038, RoRo port 043): shipping by method,
--      port and delivery address, TÜV, the 2.9% fee and the total. Moved
--      verbatim, so the buyer's and the admin's path price with the same code.
--      Internal: no API role can execute it.
--   2. public.finalize_my_invoice(): the same checks (045's ORDER_LOCKED
--      included), the same UPDATE and the same result, now priced by
--      price_order(). Same signature, SECURITY DEFINER, search_path '',
--      EXECUTE for authenticated only.
--   3. public.admin_change_order(): admins only (is_admin(auth.uid())), pending
--      invoices only (a verified, paid invoice keeps the amount that was paid).
--      p_save = false prices the requested order and returns the stored order
--      ("before"), the new one ("after") and a key of both: the admin page
--      shows both totals. p_save = true writes the new order only while both
--      still give that key and the new total is the one shown (else
--      ORDER_CHANGED: another change, a port switched off or a price change
--      since the preview), and records it in admin_audit_log.
--      SECURITY DEFINER, search_path '', EXECUTE for authenticated only. The
--      order-freeze trigger (045) already lets admins change a frozen order.
-- Pricing also lives in src/lib/distance.ts (web and buyer app): change
-- price_order() and both distance.ts files together.
-- Creates no table (no grants needed). Idempotent.
-- =====================================================================

-- 1. The pricing, in one place.
create or replace function public.price_order(
  p_amount_eur      numeric,
  p_shipping_method text,
  p_line1           text,
  p_line2           text,
  p_city            text,
  p_postal_code     text,
  p_country         text,             -- ISO 3166-1 alpha-2
  p_latitude        double precision,
  p_longitude       double precision,
  p_extras          jsonb,            -- [{ "name": ... }]; any price is ignored
  p_port            text,             -- RoRo destination for standard shipping
  out o_method      text,
  out o_port        text,
  out o_ship        numeric,
  out o_km          integer,
  out o_address     text,
  out o_line1       text,
  out o_line2       text,
  out o_city        text,
  out o_postal      text,
  out o_country     text,
  out o_lat         double precision,
  out o_lon         double precision,
  out o_extras      jsonb,
  out o_ext_eur     numeric,
  out o_fee         numeric,
  out o_total       numeric
)
language plpgsql
stable
set search_path = ''
as $$
declare
  -- Pricing mirrors src/lib/distance.ts (PORT_FLAT_EUR, DOOR_PER_KM_EUR,
  -- OTHER_DEFAULT_KM, HAMBURG_PORT, DISTANCE_KM, ISO2_TO_NAME, TUV_EUR) and the
  -- 2.9% fee (PLATFORM_FEE_PCT). Change both sides together.
  c_port_flat_eur constant numeric          := 4500;
  c_door_per_km   constant numeric          := 3.5;
  c_other_km      constant integer          := 800;
  c_hamburg_lat   constant double precision := 53.5375;
  c_hamburg_lon   constant double precision := 9.9778;
  c_tuv_name      constant text             := 'German Registration (TÜV)';
  c_tuv_eur       constant numeric          := 3570;
  c_fee_pct       constant numeric          := 0.029;
  c_km_table      constant jsonb := '{
    "germany":     {"_default": 400, "cities": {"berlin": 290, "munich": 770, "münchen": 770, "munchen": 770, "muenchen": 770,
                    "hamburg": 0, "frankfurt": 490, "frankfurt am main": 490, "cologne": 430, "köln": 430, "koln": 430,
                    "koeln": 430, "stuttgart": 670, "düsseldorf": 410, "dusseldorf": 410, "duesseldorf": 410,
                    "hannover": 150, "hanover": 150, "leipzig": 380, "dresden": 470}},
    "netherlands": {"_default": 460, "cities": {"amsterdam": 460, "rotterdam": 460, "the hague": 480, "den haag": 480}},
    "belgium":     {"_default": 580, "cities": {"brussels": 600, "bruxelles": 600, "brussel": 600, "antwerp": 560, "antwerpen": 560}},
    "austria":     {"_default": 880, "cities": {"vienna": 900, "wien": 900, "salzburg": 850, "innsbruck": 870}},
    "france":      {"_default": 850, "cities": {"paris": 800, "lyon": 1100, "strasbourg": 700}},
    "switzerland": {"_default": 950, "cities": {"zurich": 850, "zürich": 850, "geneva": 1050, "genève": 1050, "geneve": 1050, "genf": 1050}},
    "czechia":     {"_default": 600, "cities": {"prague": 600, "praha": 600}},
    "poland":      {"_default": 780, "cities": {"warsaw": 720, "warszawa": 720, "krakow": 850, "kraków": 850}}
  }';
  v_method  text := case when p_shipping_method = 'door_to_door' then 'door_to_door' else 'standard' end;
  v_line1   text := nullif(btrim(p_line1), '');
  v_line2   text := nullif(btrim(p_line2), '');
  v_city    text := nullif(btrim(p_city), '');
  v_postal  text := nullif(btrim(p_postal_code), '');
  v_country text := nullif(upper(btrim(p_country)), '');
  v_lat     double precision;
  v_lon     double precision;
  v_s1      double precision;
  v_s2      double precision;
  v_x       double precision;
  v_entry   jsonb;
  v_ci      text;
  v_km      integer;
  v_ship    numeric;
  v_extras  jsonb   := '[]'::jsonb;
  v_ext_eur numeric := 0;
  v_fee     numeric;
  v_total   numeric;
  v_address text;
  v_port    text;
begin
  -- Geocoded coordinates count only when both are present and on the globe.
  if p_latitude between -90 and 90 and p_longitude between -180 and 180 then
    v_lat := p_latitude;
    v_lon := p_longitude;
  end if;

  -- serverShippingEur(): standard = flat; door-to-door = flat + €3.50/km from
  -- Hamburg port — Haversine × 1.3 on coordinates, else the country/city table.
  if v_method = 'door_to_door' then
    if v_lat is not null then
      v_s1 := sin((((v_lat - c_hamburg_lat) * pi()) / 180) / 2);
      v_s2 := sin((((v_lon - c_hamburg_lon) * pi()) / 180) / 2);
      v_x  := 2 * 6371 * asin(least(1, sqrt(
                v_s1 * v_s1 + cos((c_hamburg_lat * pi()) / 180) * cos((v_lat * pi()) / 180) * (v_s2 * v_s2)
              ))) * 1.3::double precision;
      -- Math.round(): nearest integer, ties up — kept in double precision as JS does.
      v_km := greatest(0, (floor(v_x) + case when v_x - floor(v_x) >= 0.5 then 1 else 0 end)::integer);
    else
      v_entry := c_km_table -> (case v_country
                   when 'DE' then 'germany'  when 'NL' then 'netherlands' when 'BE' then 'belgium'
                   when 'AT' then 'austria'  when 'FR' then 'france'      when 'CH' then 'switzerland'
                   when 'CZ' then 'czechia'  when 'PL' then 'poland'      else '' end);
      v_ci := lower(coalesce(v_city, ''));
      v_km := case
                when v_entry is null then c_other_km
                when v_ci <> '' and (v_entry -> 'cities') ? v_ci then (v_entry -> 'cities' ->> v_ci)::integer
                else (v_entry ->> '_default')::integer
              end;
    end if;
    v_ship := c_port_flat_eur + round(v_km * c_door_per_km);
  else
    v_km   := null;
    v_ship := c_port_flat_eur;
  end if;

  -- 043: the RoRo port the buyer chose (same flat price for every port). Only an
  -- active RoRo destination counts; anything else, or none, is Hamburg. Door-to-
  -- door has no port (it is priced from Hamburg).
  if v_method = 'standard' then
    select r.destination_port into v_port
      from public.shipping_rates r
     where r.method = 'roro' and r.active
       and lower(r.destination_port) = lower(btrim(coalesce(p_port, '')))
     order by r.sort_order
     limit 1;
    v_port := coalesce(v_port, 'Hamburg');
  end if;

  -- serverPriceExtras(): names only; the price always comes from here.
  if jsonb_typeof(p_extras) = 'array' and exists (
       select 1
         from jsonb_array_elements(p_extras) e
        where jsonb_typeof(e) = 'object'
          and coalesce(e ->> 'name', '') ~* 't[üÜu]v|german registration'
     ) then
    v_extras  := jsonb_build_array(jsonb_build_object('name', c_tuv_name, 'price_eur', c_tuv_eur));
    v_ext_eur := c_tuv_eur;
  end if;

  v_fee     := round(p_amount_eur * c_fee_pct, 2);
  v_total   := round(p_amount_eur + v_fee + v_ship + v_ext_eur, 2);
  v_address := nullif(concat_ws(E'\n', v_line1, v_line2, nullif(concat_ws(' ', v_postal, v_city), ''), v_country), '');

  o_method  := v_method;
  o_port    := v_port;
  o_ship    := v_ship;
  o_km      := v_km;
  o_address := v_address;
  o_line1   := v_line1;
  o_line2   := v_line2;
  o_city    := v_city;
  o_postal  := v_postal;
  o_country := v_country;
  o_lat     := v_lat;
  o_lon     := v_lon;
  o_extras  := v_extras;
  o_ext_eur := v_ext_eur;
  o_fee     := v_fee;
  o_total   := v_total;
end
$$;

revoke all on function public.price_order(numeric, text, text, text, text, text, text, double precision, double precision, jsonb, text)
  from public, anon, authenticated, service_role;

-- 2. The buyer's write path, priced by price_order().
create or replace function public.finalize_my_invoice(
  p_invoice_id      uuid,
  p_shipping_method text,
  p_line1           text             default null,
  p_line2           text             default null,
  p_city            text             default null,
  p_postal_code     text             default null,
  p_country         text             default null,           -- ISO 3166-1 alpha-2
  p_latitude        double precision default null,
  p_longitude       double precision default null,
  p_extras          jsonb            default '[]'::jsonb,    -- [{ "name": ... }]; any price is ignored
  p_port            text             default null            -- RoRo destination for standard shipping (043)
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_inv public.invoices%rowtype;
  v_p   record;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;

  -- Only the caller's own invoice, and only while it is still pending.
  select * into v_inv
    from public.invoices
   where id = p_invoice_id and buyer_id = v_uid
     for update;
  if not found then
    raise exception 'INVOICE_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_inv.status <> 'pending' then
    raise exception 'INVOICE_NOT_PENDING' using errcode = 'P0001';
  end if;

  -- 045: once the buyer has declared payment (payment_confirmed_at, set by the
  -- payment proof upload), a confirmed order is frozen: shipping method, port,
  -- delivery address and TÜV can no longer be changed by the buyer. An order
  -- whose details were never confirmed (shipping_method is null) can still be
  -- confirmed once. Admins change a frozen order with admin_change_order() (046).
  if v_inv.payment_confirmed_at is not null and v_inv.shipping_method is not null then
    raise exception 'ORDER_LOCKED' using errcode = 'P0001';
  end if;

  -- 046: priced by price_order(), the same code as an admin's change.
  select * into v_p
    from public.price_order(v_inv.amount_eur, p_shipping_method, p_line1, p_line2, p_city,
                            p_postal_code, p_country, p_latitude, p_longitude, p_extras, p_port);

  update public.invoices
     set shipping_method      = v_p.o_method,
         shipping_port        = v_p.o_port,
         shipping_eur         = v_p.o_ship,
         shipping_distance_km = v_p.o_km,
         shipping_address     = v_p.o_address,
         shipping_line1       = v_p.o_line1,
         shipping_line2       = v_p.o_line2,
         shipping_city        = v_p.o_city,
         shipping_postal_code = v_p.o_postal,
         shipping_country     = v_p.o_country,
         shipping_latitude    = v_p.o_lat,
         shipping_longitude   = v_p.o_lon,
         extras               = v_p.o_extras,
         extras_eur           = v_p.o_ext_eur,
         platform_fee_eur     = v_p.o_fee,
         total_eur            = v_p.o_total
   where id = v_inv.id;

  return jsonb_build_object(
    'invoice_id',           v_inv.id,
    'invoice_number',       v_inv.invoice_number,
    'shipping_method',      v_p.o_method,
    'shipping_port',        v_p.o_port,
    'shipping_eur',         v_p.o_ship,
    'shipping_distance_km', v_p.o_km,
    'shipping_address',     v_p.o_address,
    'extras',               v_p.o_extras,
    'extras_eur',           v_p.o_ext_eur,
    'amount_eur',           v_inv.amount_eur,
    'platform_fee_eur',     v_p.o_fee,
    'total_eur',            v_p.o_total
  );
end
$$;

revoke all on function public.finalize_my_invoice(uuid, text, text, text, text, text, text, double precision, double precision, jsonb, text)
  from public, anon, authenticated, service_role;
grant execute on function public.finalize_my_invoice(uuid, text, text, text, text, text, text, double precision, double precision, jsonb, text)
  to authenticated;

-- 3. An admin changes an order (frozen or not) on a pending invoice: preview,
--    then save exactly what was previewed.
create or replace function public.admin_change_order(
  p_invoice_id      uuid,
  p_shipping_method text,
  p_line1           text             default null,
  p_line2           text             default null,
  p_city            text             default null,
  p_postal_code     text             default null,
  p_country         text             default null,           -- ISO 3166-1 alpha-2
  p_latitude        double precision default null,
  p_longitude       double precision default null,
  p_extras          jsonb            default '[]'::jsonb,    -- [{ "name": ... }]; any price is ignored
  p_port            text             default null,           -- RoRo destination for standard shipping
  p_save            boolean          default false,          -- false: price only; true: write
  p_expected_key    text             default null,           -- "key" of the preview the admin saw
  p_expected_total  numeric          default null            -- the new total the admin saw
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := auth.uid();
  v_inv     public.invoices%rowtype;
  v_p       record;
  v_key     text;
  v_before  jsonb;
  v_after   jsonb;
  v_changed boolean;
begin
  if v_uid is null or not public.is_admin(v_uid) then
    raise exception 'ADMIN_REQUIRED' using errcode = '42501';
  end if;

  select * into v_inv
    from public.invoices
   where id = p_invoice_id
     for update;
  if not found then
    raise exception 'INVOICE_NOT_FOUND' using errcode = 'P0002';
  end if;
  -- A verified (paid) or cancelled invoice keeps the amounts that were paid.
  if v_inv.status <> 'pending' then
    raise exception 'INVOICE_NOT_PENDING' using errcode = 'P0001';
  end if;

  select * into v_p
    from public.price_order(v_inv.amount_eur, p_shipping_method, p_line1, p_line2, p_city,
                            p_postal_code, p_country, p_latitude, p_longitude, p_extras, p_port);

  v_before := jsonb_build_object(
    'shipping_method',      v_inv.shipping_method,
    'shipping_port',        v_inv.shipping_port,
    'shipping_eur',         v_inv.shipping_eur,
    'shipping_distance_km', v_inv.shipping_distance_km,
    'shipping_address',     v_inv.shipping_address,
    'shipping_line1',       v_inv.shipping_line1,
    'shipping_line2',       v_inv.shipping_line2,
    'shipping_city',        v_inv.shipping_city,
    'shipping_postal_code', v_inv.shipping_postal_code,
    'shipping_country',     v_inv.shipping_country,
    'extras',               v_inv.extras,
    'extras_eur',           v_inv.extras_eur,
    'amount_eur',           v_inv.amount_eur,
    'platform_fee_eur',     v_inv.platform_fee_eur,
    'total_eur',            v_inv.total_eur
  );
  v_after := jsonb_build_object(
    'shipping_method',      v_p.o_method,
    'shipping_port',        v_p.o_port,
    'shipping_eur',         v_p.o_ship,
    'shipping_distance_km', v_p.o_km,
    'shipping_address',     v_p.o_address,
    'shipping_line1',       v_p.o_line1,
    'shipping_line2',       v_p.o_line2,
    'shipping_city',        v_p.o_city,
    'shipping_postal_code', v_p.o_postal,
    'shipping_country',     v_p.o_country,
    'extras',               v_p.o_extras,
    'extras_eur',           v_p.o_ext_eur,
    'amount_eur',           v_inv.amount_eur,
    'platform_fee_eur',     v_p.o_fee,
    'total_eur',            v_p.o_total
  );
  v_changed := v_after is distinct from v_before;
  -- What the preview showed: the stored order (every column a change writes)
  -- and the new order as priced now. Saving recomputes both, so the key only
  -- matches if neither moved since the preview.
  v_key := md5(row(v_inv.shipping_method, v_inv.shipping_port, v_inv.shipping_eur, v_inv.shipping_distance_km,
                   v_inv.shipping_address, v_inv.shipping_line1, v_inv.shipping_line2, v_inv.shipping_city,
                   v_inv.shipping_postal_code, v_inv.shipping_country, v_inv.shipping_latitude,
                   v_inv.shipping_longitude, v_inv.extras, v_inv.extras_eur, v_inv.amount_eur,
                   v_inv.platform_fee_eur, v_inv.total_eur)::text
               || '|' || v_after::text);

  if coalesce(p_save, false) then
    -- Save what was previewed, or nothing: another change since the preview, or
    -- a different price now, sends the admin back to the preview.
    if p_expected_key is distinct from v_key or p_expected_total is distinct from v_p.o_total then
      raise exception 'ORDER_CHANGED' using errcode = 'P0001';
    end if;
    if v_changed then
      update public.invoices
         set shipping_method      = v_p.o_method,
             shipping_port        = v_p.o_port,
             shipping_eur         = v_p.o_ship,
             shipping_distance_km = v_p.o_km,
             shipping_address     = v_p.o_address,
             shipping_line1       = v_p.o_line1,
             shipping_line2       = v_p.o_line2,
             shipping_city        = v_p.o_city,
             shipping_postal_code = v_p.o_postal,
             shipping_country     = v_p.o_country,
             shipping_latitude    = v_p.o_lat,
             shipping_longitude   = v_p.o_lon,
             extras               = v_p.o_extras,
             extras_eur           = v_p.o_ext_eur,
             platform_fee_eur     = v_p.o_fee,
             total_eur            = v_p.o_total
       where id = v_inv.id;

      insert into public.admin_audit_log (actor_id, entity_type, entity_id, action, changes)
      values (v_uid, 'invoice', v_inv.id, 'change_order', jsonb_build_object('from', v_before, 'to', v_after));
    end if;
  end if;

  return jsonb_build_object(
    'invoice_id', v_inv.id,
    'key',        v_key,
    'changed',    v_changed,
    'saved',      coalesce(p_save, false) and v_changed,
    'before',     v_before,
    'after',      v_after
  );
end
$$;

revoke all on function public.admin_change_order(uuid, text, text, text, text, text, text, double precision, double precision, jsonb, text, boolean, text, numeric)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_change_order(uuid, text, text, text, text, text, text, double precision, double precision, jsonb, text, boolean, text, numeric)
  to authenticated;

notify pgrst, 'reload schema';
