# Khaleeq Engineering App

A web app for phone and computer, in **English and اردو**. It covers:

- **Quotations, Estimates, Invoices, Sales, Purchases**: create, edit any time, print or save as PDF, and send on **WhatsApp**
  - Amount in words (Rupees … Only) and a Paid / Partly paid / Unpaid stamp
  - Quotation status: Pending, Accepted, Rejected; one click turns a quotation into an invoice
- **Payments linked to invoices**: a payment in the khata marks invoices Paid automatically (oldest first, or choose the bill)
- **Inventory / Stock**: purchases add stock and invoices remove it, with low-stock alerts; you cannot sell more than you have
- **Customer and Dealer Khata**: balances (baqaya), unpaid bills, printable statement, WhatsApp statement
- **Invoices for dealers**: bill a dealer from their khata (Add invoice); the dealer khata shows both what we owe them and what they owe us, and sets one off against the other
- **Bill photos**: attach photos or PDFs of bills to purchases, expenses and khata entries; the dealer khata shows all their bills in one place. Photos are made smaller on the phone, saved on the device first and uploaded to Supabase Storage (bucket `bills`) when online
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

## Logins and online sync (Supabase)

Everyone has their own email and password. The first account becomes **Admin**; every new account waits until the Admin picks a role in **Users**:

| Role     | Sees                                   |
|----------|----------------------------------------|
| Admin    | Everything, including Users            |
| Office   | Business, stock, khata, expenses       |
| Engineer | Calculator only (no business data on their phone) |
| Blocked  | Nothing                                |

Admin and Office data is saved on the device and synced to Supabase, so laptop and mobile show the same data. Offline changes are sent when the internet returns.

### One-time Supabase setup

1. Supabase → **SQL Editor** → New query → paste `supabase/setup.sql` → **Run**.
2. Supabase → **Authentication → Sign In / Providers → Email** → turn off **Confirm email** (the Admin approves new accounts instead).
3. Supabase → **Authentication → URL Configuration** → set **Site URL** to the app link (for password reset emails).

The project URL and publishable key are in `app.js` (`CLOUD`). The publishable key is safe in the app; the security rules in `setup.sql` protect the data.

## Files

- `index.html`, `app.js`, `i18n.js` (Urdu text), `styles.css`: the app
- `manifest.webmanifest`, `sw.js`, `icon-*.png`: install on phone and offline use
- `vendor/supabase.js`: Supabase library (v2.119.0), kept in the app so it works offline
- `supabase/setup.sql`: database tables and security rules
- `khaleeq-app.html`: the whole app in one file, made with `python3 build.py`

## Important

Supabase free projects pause after a week with no use, and the free plan has no automatic backups.
Use **Settings & Backup → Download backup** now and then; the app reminds you every month.
