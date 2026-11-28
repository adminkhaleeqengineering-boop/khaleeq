# Khaleeq Engineering App

A web app for phone and computer, in **English and اردو**. It covers:

- **Quotations, Estimates, Invoices, Sales, Purchases**: create, edit any time, print or save as PDF, and send on **WhatsApp**
  - Amount in words (Rupees … Only) and a Paid / Partly paid / Unpaid stamp
  - Quotation status: Pending, Accepted, Rejected; one click turns a quotation into an invoice
- **Payments linked to invoices**: a payment in the khata marks invoices Paid automatically (oldest first, or choose the bill)
- **Inventory / Stock**: purchases add stock and invoices remove it, with low-stock alerts; you cannot sell more than you have
- **Customer and Dealer Khata**: balances (baqaya), unpaid bills, printable statement, WhatsApp statement
- **Expenses**: rent, salary, fuel and more, by month and category
- **Reports & Profit**: sales, cost of goods, gross and net profit, cash flow, and product-wise, customer-wise and expense-wise reports for any dates
- **Activity log**: who created, edited or deleted what, and when
- **Engineer Calculator**:
  - Civil: concrete, brick wall, steel bars, plaster, unit converter
  - Electrical: find watts, ampere and voltage for single phase, three phase and DC, plus Ohm's law
- **Invoice design**: logo with adjustable size, colour, tagline, bank details, terms, footer, and printing in English or Urdu
- **Auto save and offline**: every change is saved on the device at once, half-finished invoices are kept as drafts, and the app works without internet once opened from the website
- **Install on phone**: home-screen icon when opened from the website
- **Weekly backup reminder**

## Logins (Phase 1)

| Login    | Sees                          | Starting PIN |
|----------|-------------------------------|--------------|
| Admin    | Everything                    | 1234         |
| Office   | Business, stock, khata        | 1111         |
| Engineer | Calculator only               | 2222         |

Change the PINs in **Settings & Backup**. Phase 2 replaces PINs with a personal login for each user and syncs data online (Supabase).

## Files

- `index.html`, `app.js`, `i18n.js` (Urdu text), `styles.css`: the app
- `manifest.webmanifest`, `sw.js`, `icon-*.png`: install on phone and offline use
- `khaleeq-app.html`: the whole app in one file, made with `python3 build.py`

## Important

Until Phase 2, data is saved in the browser on each device and does not sync between devices.
Use **Settings & Backup → Download backup**. The app reminds you every week.
