-- Data-preserving namespace move for the canonical finance domain.
-- All rows, primary keys, foreign keys, indexes, and table grants move with their relations.
-- No table is copied, dropped, or recreated.
BEGIN;
CREATE SCHEMA IF NOT EXISTS finance;
ALTER TABLE public."PaymentChannel" SET SCHEMA finance;
ALTER TABLE public."PaymentWallet" SET SCHEMA finance;
ALTER TABLE public."Payout" SET SCHEMA finance;
ALTER TABLE public."FinanceAccount" SET SCHEMA finance;
ALTER TABLE public."LedgerEntry" SET SCHEMA finance;
ALTER TABLE public."FinanceTransaction" SET SCHEMA finance;
ALTER TABLE public."ReconciliationRun" SET SCHEMA finance;
ALTER TABLE public."ReconciliationItem" SET SCHEMA finance;
ALTER TABLE public."Refund" SET SCHEMA finance;
ALTER TABLE public."Dispute" SET SCHEMA finance;
ALTER TABLE public."Settlement" SET SCHEMA finance;
ALTER TABLE public."Beneficiary" SET SCHEMA finance;
ALTER TABLE public."PayoutApproval" SET SCHEMA finance;
ALTER TABLE public."CreditNote" SET SCHEMA finance;
ALTER TABLE public."TaxRate" SET SCHEMA finance;
ALTER TABLE public."ArApEntry" SET SCHEMA finance;
COMMIT;
