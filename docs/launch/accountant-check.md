# Invoices: check list for the accountant (step 2.11)

The platform issues its own invoices for subscriptions (decision 2026-12-12, step 1.8). Before
launch, please ask your accountant to look at the three sample PDFs and answer the questions below.
Items marked **[проверка]** are our reading of the law and need their confirmation.

Sample files (made by the real invoice template, with fictional companies):

- `sample-invoice-bg.pdf`: annual Growth plan, Bulgarian company, 20% VAT, paid by card.
- `sample-invoice-eu-reverse-charge.pdf`: the same plan sold to a German VAT-registered company,
  reverse charge, Bulgarian labels with English underneath.
- `sample-credit-note-bg.pdf`: credit note for a plan change, linked to invoice 0000000001.

## 1. Required details (ЗДДС чл. 114, ал. 1) [проверка]

| # | Requirement | Where on our invoice |
|---|---|---|
| 1 | Name of the document ("Фактура" / "Кредитно известие") | title, top left |
| 2 | Number: 10 digits, Arabic numerals, one continuous sequence | "Номер", e.g. 0000000001 |
| 3 | Date of issue | "Дата на издаване" |
| 4 | Supplier: name, address, ЕИК and VAT number | "Доставчик" (from SELLER_* settings) |
| 5 | Recipient: name, address, ЕИК / VAT number | "Получател" (from the company profile) |
| 6 | Quantity and kind of service | line: plan, period, quantity |
| 7 | Date of the tax event, if different from the issue date | "Дата на данъчното събитие" |
| 8 | Unit price without VAT | "Ед. цена" |
| 9 | Tax base | "Данъчна основа" |
| 10 | VAT rate | "ДДС 20%" |
| 11 | VAT amount | "ДДС" |
| 12 | Reason when no VAT is charged | e.g. "чл. 21, ал. 2 от ЗДДС и чл. 196 от Директива 2006/112/ЕО" |

Credit notes (ЗДДС чл. 115) show the number and the date of the invoice they correct
("Към фактура 0000000001 от 13.12.2026").

## 2. Questions for the accountant

1. **Tax event date for card payments.** The card is charged when the subscription starts or
   renews, and the invoice is issued the same day, so we use the payment date as both issue date
   and tax event date. Is that right for annual plans paid in advance (ЗДДС чл. 25, ал. 7)?
2. **Numbering.** One sequence for invoices and credit notes together, starting at 0000000001.
   Is a single sequence fine, or do you want a separate range?
3. **Electronic invoices.** We send PDFs only (no paper, no signature or stamp). The PDF also
   carries the invoice data as an attached JSON file. Is that acceptable? **[проверка]**
4. **Euro.** Invoices are in EUR only (Bulgaria uses the euro from 1 January 2026). Do we still
   need to show amounts in BGN anywhere? **[проверка: dual display period]**
5. **EU business customers (reverse charge).** Before a reverse-charge invoice the platform now
   checks the buyer's VAT number in VIES and prints "Проверен във VIES на <date>, № <consultation
   number>" under it. An invalid number stops the invoice for us to sort out; while VIES is down
   the invoice waits and Stripe retries for up to 3 days. Is that acceptable given the 5-day
   deadline for issuing (ЗДДС чл. 113, ал. 4)? Who files the VIES declaration (VIES декларация)?
6. **Customers outside the EU and Bulgarian companies without VAT registration.** For a Bulgarian
   company without a VAT number we charge 20% VAT. Correct?
7. **Ledger export.** What format does your accounting software need to import our sales
   (sales journal CSV, Excel, or something else)?
8. **Storage.** Invoices are kept in the database and as PDFs for 10 years. Does that meet the
   Accountancy Act (Закон за счетоводството, чл. 12)? **[проверка]**

## 3. What you need to give the platform before the first real invoice

- SELLER_NAME, SELLER_EIK, SELLER_VAT_NO, SELLER_ADDRESS (your company's exact registered data).
- Live Stripe keys (the launch check refuses test keys).
- The accountant's answers above; we change the template if anything is missing.
