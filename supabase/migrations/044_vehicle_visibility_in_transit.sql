-- =====================================================================
-- 044_vehicle_visibility_in_transit.sql — a bought car stays visible to its
-- buyer while it is picked up and in transit.
--
-- The admin lifecycle (sold → picked_up → in_transit → delivered, admin
-- vehicles page) sets the statuses picked_up and in_transit, but the vehicles
-- SELECT policy "vehicles visible per role" (003) lists only listed, in_auction,
-- sold, payment_pending, paid, collected, shipped and delivered. So the moment
-- an admin marked a sold car "Picked up", the car — and with it its photos and
-- damages, whose policies join vehicles — disappeared for its buyer: in the
-- buyer app the purchase showed "—" without a photo and the order page sent the
-- buyer back to the marketplace as "no longer available", until "Delivered".
-- Found on the Android emulator (app test, 2026-12-14).
--
-- Adds picked_up and in_transit to that list, and to the same list in
-- "market prices of public vehicles are public" (034). Every other part of both
-- policies is unchanged; sold/paid/delivered cars were already visible on the
-- same terms. Creates no table. Idempotent (ALTER POLICY).
-- =====================================================================

alter policy "vehicles visible per role" on public.vehicles
  using (
    (status = any (array[
      'listed', 'in_auction', 'sold', 'payment_pending', 'paid',
      'collected', 'shipped', 'picked_up', 'in_transit', 'delivered'
    ]::public.vehicle_status[]))
    or is_admin(auth.uid())
    or (inspector_id = auth.uid())
    or (created_by = auth.uid())
  );

alter policy "market prices of public vehicles are public" on public.vehicle_market_prices
  using (
    exists (
      select 1
        from public.vehicles v
       where v.id = vehicle_market_prices.vehicle_id
         and v.status = any (array[
           'listed', 'in_auction', 'sold', 'payment_pending', 'paid',
           'collected', 'shipped', 'picked_up', 'in_transit', 'delivered'
         ]::public.vehicle_status[])
    )
  );
