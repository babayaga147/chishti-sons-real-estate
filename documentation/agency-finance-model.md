# Agency Finance Model

## Business model

Chishti & Sons is a property brokerage/agency. It earns commission for arranging sales and rentals. It does not treat the property's sale price, monthly rent, or refundable security deposit as agency income.

## Commission rules are selected per deal

### Sale
- Commission method: fixed amount or percentage.
- Default percentage suggestion: 1%, editable for each deal.
- Commission may be charged to the buyer, seller, or both.
- When split between parties, each party has an independently entered agreed amount or percentage allocation.
- The app must prevent the same commission from being counted twice.

### Rental
- Monthly property rent is recorded as deal information only.
- Common starting rule: half of one month's rent from each party.
- Commission may be collected from landlord, tenant, or both.
- Each party's commission is independently configurable. This supports half-month from both, full-month from one party, or a custom fixed amount.
- Refundable security deposit is never agency revenue.

## Commission lifecycle

Each party's commission allocation tracks:
- agreed amount
- amount received
- outstanding balance
- payer role (buyer, seller, landlord, tenant)
- payment dates and methods
- optional receipt/reference and notes

A completed deal can create commission receivables automatically. Receivables are not treated as cash received until a payment is recorded. Partial payments reduce only that payer's outstanding balance. Revisions must preserve payment history and avoid duplicate posting.

## Agency expenses

Expenses are agency costs, not property transaction amounts. Initial categories:
- Salaries
- Salary advances
- Office rent
- Electricity and utilities
- Internet and phone
- Marketing and advertising
- Petrol and transport
- Repairs and maintenance
- Other

Each expense tracks amount, date, category, paid/unpaid status, payment method, and notes. Expense totals and balances update the finance dashboard.

## Reporting

Keep these measures distinct:
- Commission agreed / receivable
- Commission received (cash flow)
- Outstanding commission
- Expenses paid
- Expenses outstanding
- Net cash flow (commission actually received minus expenses actually paid)

Do not silently treat unpaid commission as cash or unpaid bills as paid expenses. Provide a separate accrued/earned view if needed.

## Safety and migration

- Existing deal records must remain readable.
- Existing manual finance entries must not be deleted or silently reclassified.
- Do not auto-create duplicate commission records when a deal is edited or reopened.
- Use stable IDs and payment history to support future device synchronization.
- No legacy data migration or production database change is authorized by this specification alone.
