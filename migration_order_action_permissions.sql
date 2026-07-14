BEGIN;

CREATE OR REPLACE FUNCTION public.current_user_has_action(p_action_key text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.current_user_is_ceo()
    OR EXISTS (
      SELECT 1
      FROM public.user_page_permissions permission
      WHERE permission.user_id = auth.uid()
        AND permission.page_key = p_action_key
        AND permission.can_access = true
    );
$$;

REVOKE ALL ON FUNCTION public.current_user_has_action(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_user_has_action(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.enforce_stock_order_action_permissions()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.tracking_status = 'ยกเลิก'
     AND NEW.tracking_status IS DISTINCT FROM OLD.tracking_status
     AND NOT public.current_user_has_action('action_cancel_order') THEN
    RAISE EXCEPTION 'ไม่มีสิทธิ์ยกเลิกออเดอร์';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_stock_orders_action_permissions ON public.stock_orders;
CREATE TRIGGER trg_stock_orders_action_permissions
BEFORE UPDATE OF tracking_status ON public.stock_orders
FOR EACH ROW
EXECUTE FUNCTION public.enforce_stock_order_action_permissions();

ALTER TABLE public.stock_orders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS authenticated_all ON public.stock_orders;
DROP POLICY IF EXISTS stock_orders_read ON public.stock_orders;
DROP POLICY IF EXISTS stock_orders_insert ON public.stock_orders;
DROP POLICY IF EXISTS stock_orders_update ON public.stock_orders;
DROP POLICY IF EXISTS stock_orders_delete_by_permission ON public.stock_orders;

CREATE POLICY stock_orders_read ON public.stock_orders
  FOR SELECT TO authenticated
  USING (true);

CREATE POLICY stock_orders_insert ON public.stock_orders
  FOR INSERT TO authenticated
  WITH CHECK (true);

CREATE POLICY stock_orders_update ON public.stock_orders
  FOR UPDATE TO authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY stock_orders_delete_by_permission ON public.stock_orders
  FOR DELETE TO authenticated
  USING (public.current_user_has_action('action_delete_order'));

COMMIT;

NOTIFY pgrst, 'reload schema';

