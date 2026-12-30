# Vijay Enterprises – Document Maker

A small website for making **Quotations, Proforma Invoices, Tax Invoices and Packing Lists** in the
Vijay Enterprises letterhead format. You fill in a form, see the document live, and print it as a PDF
or download it as an editable Word file.

## Using it

- **On your computer:** double-click `index.html` (opens in Chrome or Edge). No installation needed.
- **Online:** turn on GitHub Pages for this repository (Settings → Pages → branch `main`, folder `/`),
  then open `https://<user>.github.io/VE_website/`.

### Making documents
1. **+ New document** → choose Quotation / Proforma Invoice / Tax Invoice / Packing List.
2. Pick a saved client (or type a new one; it is remembered automatically).
3. Add items: the first line of the description prints **bold** on quotations, proformas and packing lists.
4. Choose currency (INR, USD, …) and GST: none (export), IGST (other state) or CGST + SGST (Gujarat).
5. Add charges such as freight. Tick “GST” on a charge if tax applies to it.
6. **Print / PDF**: in the print window choose “Save as PDF”. A4, with the letterhead on every page.
   **Word**: downloads a `.doc` you can still edit in Microsoft Word.

### One document leads to the next
From the list or the **More** menu: Quotation → Proforma Invoice → Tax Invoice → Packing List.
The client, items, prices and references are copied, and the new document links back to the old one.

### Numbering
Set in **Settings → Document numbering**. Patterns use `{SEQ}` (running number), `{FY}` (financial
year, e.g. `26-27`), `{CLIENT}` (client code) and `{YYYY}`. Examples: `VE/{CLIENT}-{SEQ}` → `VE/ADPM-010`,
`{SEQ}/{FY}` → `005/26-27`. Use “Start from” to continue the numbers you already used in Word.

### Your data
Everything is saved in the browser on the computer you use. **Settings → Backup** downloads a backup
file, and you can restore it on another computer. Clearing the browser's site data deletes the documents,
so keep backups.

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
