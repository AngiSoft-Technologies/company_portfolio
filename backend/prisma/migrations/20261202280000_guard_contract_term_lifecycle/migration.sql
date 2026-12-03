BEGIN;
CREATE OR REPLACE FUNCTION documents.guard_contract_term_lifecycle()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_contract_id text;
  v_status text;
BEGIN
  v_contract_id := CASE WHEN TG_OP='DELETE' THEN OLD."contractId" ELSE NEW."contractId" END;
  SELECT lower(status) INTO v_status FROM documents."Contract" WHERE id=v_contract_id FOR UPDATE;
  -- A cascading contract deletion has already removed the parent row.
  IF NOT FOUND THEN
    IF TG_OP='DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  IF v_status <> 'draft' THEN
    RAISE EXCEPTION 'Contract terms are immutable once the contract leaves draft (contract %, status %)',v_contract_id,v_status
      USING ERRCODE='23514', CONSTRAINT='ContractTerm_draft_only_mutation';
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "ContractTerm_draft_only_mutation"
BEFORE INSERT OR UPDATE OR DELETE ON documents."ContractTerm"
FOR EACH ROW EXECUTE FUNCTION documents.guard_contract_term_lifecycle();
COMMIT;
