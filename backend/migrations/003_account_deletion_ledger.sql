-- Keep the save ledger immutable in normal operation. The account deletion
-- endpoint opts into deleting that account's ledger rows in its transaction.
CREATE OR REPLACE FUNCTION cr.forbid_ledger_change()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'DELETE'
       AND current_setting('app.allow_account_ledger_delete', true) = 'on' THEN
        RETURN OLD;
    END IF;

    RAISE EXCEPTION 'save_ledger can not be updated or deleted. Add a correcting entry';
END;
$$;
