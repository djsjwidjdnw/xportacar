-- =====================================================================
-- 038_city_spellings.sql — door-to-door pricing: local spellings of cities that
-- are already in the distance table resolve to the same distance.
--
-- finalize_my_invoice() (migration 032) prices door-to-door from geocoded
-- coordinates when the buyer picks an address suggestion, otherwise from a
-- country/city table keyed by the lower-cased city. The table knew "munich" and
-- "cologne" but not "münchen" or "köln" (nor "Frankfurt am Main", "Bruxelles",
-- "Genf"…), so a buyer who typed München by hand was priced at the German
-- default (400 km → €5,900) instead of Munich's 770 km (€7,195): the price
-- depended on the spelling. This adds spelling variants ONLY, each mapped to the
-- distance its city already has; no distance or rate changes. The same keys are
-- added to src/lib/distance.ts (web) and the buyer app's src/lib/distance.ts.
--
-- Recreates the function from 032 unchanged apart from c_km_table (body
-- otherwise byte-identical; same signature, SECURITY DEFINER, search_path '',
-- EXECUTE for authenticated only). Creates no table. Idempotent.
-- =====================================================================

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
  p_extras          jsonb            default '[]'::jsonb     -- [{ "name": ... }]; any price is ignored
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- Pricing mirrors src/lib/distance.ts (PORT_FLAT_EUR, DOOR_PER_KM_EUR,
  -- OTHER_DEFAULT_KM, HAMBURG_PORT, DISTANCE_KM, ISO2_TO_NAME, TUV_EUR) and the
  -- 2.9% fee in src/lib/invoice/finalize.ts. Change both sides together.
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
  v_uid     uuid := auth.uid();
  v_inv     public.invoices%rowtype;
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

  v_fee     := round(v_inv.amount_eur * c_fee_pct, 2);
  v_total   := round(v_inv.amount_eur + v_fee + v_ship + v_ext_eur, 2);
  v_address := nullif(concat_ws(E'\n', v_line1, v_line2, nullif(concat_ws(' ', v_postal, v_city), ''), v_country), '');

  update public.invoices
     set shipping_method      = v_method,
         shipping_eur         = v_ship,
         shipping_distance_km = v_km,
         shipping_address     = v_address,
         shipping_line1       = v_line1,
         shipping_line2       = v_line2,
         shipping_city        = v_city,
         shipping_postal_code = v_postal,
         shipping_country     = v_country,
         shipping_latitude    = v_lat,
         shipping_longitude   = v_lon,
         extras               = v_extras,
         extras_eur           = v_ext_eur,
         platform_fee_eur     = v_fee,
         total_eur            = v_total
   where id = v_inv.id;

  return jsonb_build_object(
    'invoice_id',           v_inv.id,
    'invoice_number',       v_inv.invoice_number,
    'shipping_method',      v_method,
    'shipping_eur',         v_ship,
    'shipping_distance_km', v_km,
    'shipping_address',     v_address,
    'extras',               v_extras,
    'extras_eur',           v_ext_eur,
    'amount_eur',           v_inv.amount_eur,
    'platform_fee_eur',     v_fee,
    'total_eur',            v_total
  );
end
$$;

revoke all on function public.finalize_my_invoice(uuid, text, text, text, text, text, text, double precision, double precision, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.finalize_my_invoice(uuid, text, text, text, text, text, text, double precision, double precision, jsonb)
  to authenticated;
