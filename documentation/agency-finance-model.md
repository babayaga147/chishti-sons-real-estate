# Agency Finance Model

## Business model

Chishti & Sons is a property brokerage/agency. It earns commission for arranging sales and rentals. It does not treat the property's sale price, monthly rent, or refundable security deposit as agency income.

## Commission rules are selected per deal

### Sale
- Commission method: fixed amount or percentage.
- Default percentage suggestion: 1%, editable for each deal.
- Commission may be charged to the buyer, seller, or both.
- Each payer's agreed amount is recorded separately. The system must distinguish the total commission charged from how that commission is shared internally.

### Rental
- Monthly property rent is recorded as deal information only.
- If only one party pays commission, the usual charge is half of one month's rent.
- If both landlord and tenant pay, the amount charged to each party is entered separately; the common arrangement may be half a month's rent from each.
- Allow custom fixed amounts for exceptions.
- Refundable security deposit is never agency revenue.

## Co-broker / commission sharing

A deal may involve another commission agent or agency. Support multiple commission recipients/participants on a deal, including Chishti & Sons and collaborating agents/agencies.

- Record the total commission collected or expected from each payer (buyer, seller, landlord, tenant).
- Record how the commission pool is divided among participating agents/agencies.
- Support equal or custom percentage/fixed splits; do not assume the split is always equal or that there are only two participants.
- Track each participant's share as payable/paid separately.
- The same commission must not be counted twice as agency income. Chishti & Sons' revenue is its own retained share, not the entire commission pool when another agent is entitled to a portion.
- Keep payer-side collection and agent-side distribution as separate records so the system can reconcile money received, money owed to co-brokers, and the agency's retained amount.

## Commission lifecycle

For each payer allocation, track:
- agreed amount
- amount received
- outstanding balance
- payer role (buyer, seller, landlord, tenant)
- payment dates and methods
- optional receipt/reference and notes

For each participating agent/agency, track:
- participant name or linked contact/business record
- agreed share (fixed amount or percentage)
- amount paid
- amount still payable

A completed deal can create commission receivables automatically. Receivables are not treated as cash received until a payment is recorded. Partial payments reduce only the relevant payer's outstanding balance. Co-broker payments reduce only the relevant payable balance. Revisions must preserve payment history and avoid duplicate posting.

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
- Total commission agreed / receivable from all payers
- Commission actually received
- Outstanding commission
- Commission share payable to co-brokers
- Chishti & Sons' retained commission
- Expenses paid
- Expenses outstanding
- Net cash flow (cash retained from commission after co-broker payouts, minus agency expenses actually paid)

Do not silently treat unpaid commission as cash or unpaid bills as paid expenses. Provide a separate accrued/earned view if needed.

## Safety and migration

- Existing deal records must remain readable.
- Existing manual finance entries must not be deleted or silently reclassified.
- Do not auto-create duplicate commission records when a deal is edited or reopened.
- Use stable IDs and payment history to support future device synchronization.
- No legacy data migration or production database change is authorized by this specification alone.


## Manual entry and monthly payment reminders

- Every agency financial entry is created manually by the user. This includes salaries, salary advances, office rent, utilities, bills, marketing, transport, maintenance, commission receipts, and co-broker payouts.
- The app must not automatically generate or post recurring expense entries.
- Provide a monthly reminder on the 5th day of each month to review upcoming payments.
- The reminder is a prompt only. It must not mark anything as due/paid or create a financial entry.
- Upcoming payment items are shown only when the user has manually entered them with a due date and an unpaid or partially paid balance.
- Allow the user to mark reminders reviewed or dismiss them without changing the underlying payment or expense record.
