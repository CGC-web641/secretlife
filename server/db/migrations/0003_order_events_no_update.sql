-- order_events is the customer-visible timeline: rows are added, never changed.
-- DELETE stays allowed so deleting an order can cascade to its events (test data, erasure).
CREATE OR REPLACE FUNCTION order_events_block_update() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'order_events is append-only (% blocked)', TG_OP
    USING ERRCODE = 'insufficient_privilege';
END;
$$;--> statement-breakpoint
CREATE TRIGGER order_events_no_update
  BEFORE UPDATE ON "order_events"
  FOR EACH ROW EXECUTE FUNCTION order_events_block_update();
