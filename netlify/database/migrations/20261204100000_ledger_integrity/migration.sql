-- Ledger integrity enforced by the database itself, not only the app.

-- 1. Each line is either a debit or a credit, never negative, never both, never zero.
ALTER TABLE "JournalLine"
  ADD CONSTRAINT "journal_line_amounts_valid"
  CHECK (debit >= 0 AND credit >= 0 AND (debit = 0) <> (credit = 0));

-- 2. Every journal entry must balance (sum of debits = sum of credits) and have at
--    least two lines. Checked at COMMIT so an entry and its lines can be inserted together.
CREATE OR REPLACE FUNCTION paynora_check_entry_balanced() RETURNS trigger AS $$
DECLARE
  eid text;
  d numeric;
  c numeric;
  n int;
BEGIN
  IF TG_TABLE_NAME = 'JournalEntry' THEN
    eid := NEW.id;
  ELSIF TG_OP = 'DELETE' THEN
    eid := OLD."entryId";
  ELSE
    eid := NEW."entryId";
  END IF;
  -- entry deleted entirely (cascade): nothing to check
  IF NOT EXISTS (SELECT 1 FROM "JournalEntry" WHERE id = eid) THEN
    RETURN NULL;
  END IF;
  SELECT COALESCE(SUM(debit),0), COALESCE(SUM(credit),0), COUNT(*)
    INTO d, c, n FROM "JournalLine" WHERE "entryId" = eid;
  IF n < 2 THEN
    RAISE EXCEPTION 'Journal entry % must have at least two lines', eid;
  END IF;
  IF d <> c THEN
    RAISE EXCEPTION 'Journal entry % is unbalanced: debits % <> credits %', eid, d, c;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER journal_line_balanced
  AFTER INSERT OR UPDATE OR DELETE ON "JournalLine"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION paynora_check_entry_balanced();

CREATE CONSTRAINT TRIGGER journal_entry_balanced
  AFTER INSERT ON "JournalEntry"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION paynora_check_entry_balanced();

-- 3. Posted history is append-only: lines can't be edited after posting.
--    (Corrections are made with reversing entries, which keeps a full audit trail.)
CREATE OR REPLACE FUNCTION paynora_lines_immutable() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Posted journal lines cannot be modified; post a reversing entry instead';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER journal_line_immutable
  BEFORE UPDATE ON "JournalLine"
  FOR EACH ROW EXECUTE FUNCTION paynora_lines_immutable();
