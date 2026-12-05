/*
# Allow 'adjust' transaction kind

1. Plain-English explanation
   Admin balance edits are recorded with kind 'adjust'; the list check updated.

2. Modified Tables
   - `transactions`: kind check adds 'adjust'.
*/

ALTER TABLE transactions DROP CONSTRAINT IF EXISTS transactions_kind_check;
ALTER TABLE transactions ADD CONSTRAINT transactions_kind_check
CHECK (kind IN ('swap', 'deposit', 'withdraw', 'invest', 'profit', 'adjust'));
