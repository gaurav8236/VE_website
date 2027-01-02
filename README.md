# Vijay Enterprises – Document Maker

A small website for making **Quotations, Proforma Invoices, Tax Invoices, Packing Lists and Purchase Orders** in the
Vijay Enterprises letterhead format. You fill in a form, see the document live, and print it as a PDF
or download it as an editable Word file.

## Using it

- **On your computer:** double-click `index.html` (opens in Chrome or Edge). No installation needed.
- **Online:** turn on GitHub Pages for this repository (Settings → Pages → branch `main`, folder `/`),
  then open `https://<user>.github.io/VE_website/`.

### Making documents
1. **+ New document** → choose Quotation / Proforma Invoice / Tax Invoice / Packing List.
2. Pick a saved client (or type a new one; it is remembered automatically).
3. Add items. Choose what prints **bold** in a description: the first line, the first line and labels such as
   `Size :` / `MOC :`, or nothing. Put `*stars*` around any other text to make it bold.
   Tick **One price for all items** for a lump-sum price (printed once across all the rows).
4. Choose currency (INR, USD, …) and GST: none (export), IGST (other state) or CGST + SGST (Gujarat).
5. Add charges such as freight. Tick “GST” on a charge if tax applies to it.
6. **Print / PDF**: in the print window choose “Save as PDF”. A4, with the letterhead on every page.
   **Word**: downloads a `.doc` you can still edit in Microsoft Word.

### One document leads to the next
From the list or the **More** menu: Quotation → Proforma Invoice → Tax Invoice → Packing List.
The client, items, prices and references are copied, and the new document links back to the old one.

**Proforma invoices** come in three kinds, in the letter layout:
- **For advance**: shows the order value and “Payable Advance Amount @40%”. The % is read from the payment terms
  (“40% Advance, …”). The subject is “Your P.O. no. … Dtd. …” from the customer's P.O. no.
- **For final payment**: shows GST, “Less Advance Received” (the payments recorded on the sale, or a figure you type)
  and the net receivable, with the final-payment letter paragraph.
- **Full amount**: the whole value is payable.
Tick **Revised** to print “REVISED PROFORMA INVOICE”. Bank details print after the table.

**Purchase orders** go to your vendors. Make one from a sale (or its quotation/proforma): the items are copied
with the prices left empty for your buying prices. Add a discount % if the vendor gives one. A PO never counts as a
sale. **Record vendor bill** turns it into a purchase entry for the same sale, so profit is worked out.

### Numbering
Set in **Settings → Document numbering**. Patterns use `{SEQ}` (running number), `{FY}` (financial
year, e.g. `26-27`), `{FYL}` (e.g. `2026-27`), `{CLIENT}` (client or vendor code) and `{YYYY}`. Every number starts
with `VE-` by default: quotation `VE-{CLIENT}-{SEQ}` → `VE-ADPM-010`, proforma `VE-PI-{SEQ}/{FY}` → `VE-PI-008/26-27`,
tax invoice `VE-{SEQ}/{FY}` → `VE-005/26-27`, packing list `VE-PL-{SEQ}/{FY}`, purchase order `VE-PO-{SEQ}/{FY}`.
Documents made earlier keep their numbers, and the running number carries on. Use “Start from” to continue the
numbers you already used in Word.

Each new document takes the next free number in its own series automatically, and the editor shows the
previous number (and warns if a number is already used). If you type a number by hand, the next document
continues from it. For quotations you can count separately per client (Settings → “Count separately for each client”).

### Sales, stages and payments
Every quotation (or any first document) starts a **sale**. The proforma, invoice and packing list made from it
join the same sale. Open **Sales** to see each one with its stage: Enquiry → Quotation sent → Waiting for advance →
Advance received → In progress → Ready for dispatch → Dispatched → Waiting for payment → **Completed** / Cancelled.
Making a document moves the stage forward; otherwise change it yourself. A sale is **completed only when you click
“Mark sale as completed”**. On the sale page, record payments received (advance, balance) and the purchases made for it.

### Order flow (domestic and export)
Each sale page shows the steps of the order, with the next one highlighted. Switch a sale between **Domestic** and
**Export** (a sale in a foreign currency is export by default).
- Domestic: quotation → customer approved (P.O. no.) → purchase order to supplier → advance proforma → advance
  received → final-payment proforma → full payment → tax invoice → packing list → e-way bill / LR → dispatched → completed.
- Export: the same up to the payment, then export invoice (under LUT) → packing list → shipping bill → B/L or AWB →
  certificate of origin → shipped → e-BRC → completed.

Each step has its button (make the document, record the payment with the amount filled in, or mark it done with a
note such as the LR or B/L no.). Steps can be done in any order, skipped or undone, and the stage stays yours to change.
The customer's P.O. no. entered at “approved” is filled into the proformas and invoices of that sale.
An **export invoice** (tick “Export invoice” on a tax invoice) prints port of loading and discharge, country of
origin, destination, vessel and B/L, and the LUT line when no IGST is charged. Enter your LUT ARN in Settings.

### Follow-ups
**Follow-ups** lists sales that are waiting: quotations with no reply, approved orders with no supplier PO, advance
or final payment not received, invoices unpaid after the credit days, and material ready but not dispatched. The
number on the menu shows how many. Change the days in Settings. “Followed up” notes the date and hides it for a few days.

### Item catalogue
**Items** keeps the items you sell and buy often, with HSN, unit and prices. In any document, type in
**Add from catalogue** to add one; each item also shows its last selling and buying price. Items you typed in earlier
documents are listed too, ready to save.

### Purchases and reports
**Purchases**: enter vendor bills (amount before GST, GST rate) and link each to its sale.
**Reports**: by financial year or month: sales and output GST (from tax invoices), purchases and input GST,
net GST payable, profit from completed sales (sale − linked purchases, before GST), and client-wise and
vendor-wise totals, each downloadable as CSV. Set an exchange rate on export (USD etc.) sales so they count in ₹.

### Your data (online database)
Data is saved in a Supabase database, so every computer sees the same documents, sales and purchases,
and changes show up on the others live. Each computer signs in once (Supabase user + password) and then
stays signed in. The button in the top bar shows whether everything is saved online; changes made
without internet are uploaded when the connection returns.

- Tables and security rules: `supabase/schema.sql` (run once in the Supabase SQL editor). If you set up the
  database before the item catalogue was added, run `supabase/update-2-catalogue.sql` once as well.
- Connection: `js/config.js` holds the project URL and the **publishable** key. Never put the secret /
  service_role key there.
- Who may use it: add a user under Supabase → Authentication → Users **and** add the same email (small
  letters) to the `team_members` table.
- The first sign-in in a browser that already has documents offers to upload them.
- **Settings → Backup** still downloads a full backup file; keep one now and then (the free Supabase plan
  has no automatic backups).

To run without the online database, empty `supabaseKey` in `js/config.js`; data then stays in the browser.

## Files
| Path | What it is |
|---|---|
| `index.html` | the app |
| `css/app.css` | app screens |
| `css/doc.css` | the printed document layout (A4) |
| `js/templates.js` | the layout of each document type |
| `js/store.js` | saved data, numbering, totals and GST |
| `js/utils.js` | amount in words (Indian lakh/crore), money and date formats |
| `js/export.js` | print/PDF, Word download, backup |
| `js/app.js` | screens and the editor |
| `js/logo-data.js`, `assets/logo.png` | the VE logo |
