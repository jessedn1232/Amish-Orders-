# Amish Orders

Mobile-friendly order entry for Vital Health Global sales representatives. Reps browse the US price list, write a customer order, track it, and send it to corporate as a spreadsheet or an email summary.

Orders are stored in a SQLite database on the server, so they remain after the browser is closed.

## Run

```bash
npm install
npm test
npm run build
npm start
```

The app listens on `0.0.0.0:$PORT` (port 3000 if `PORT` is not set).

For local UI work with live reload:

```bash
npm run dev
```

That starts the API on port 3000 and the Vite dev server on port 5173.

Set `DATABASE_PATH` to store the SQLite file somewhere other than `data/amish-orders.sqlite`.

## What you can do

- **New order.** Search single products, the five US starter packs, and Shopify bundles. Choose Retail (Customer), Affiliate (Preferred Member), Influencer, or Loyalty. The tier recalculates line prices. Items without a price for that tier show N/A and can use another tier as a fallback or a custom unit price. Starter packs keep their official pack price on every tier and offer the $29.99 annual Preferred Member fee, checked by default.
- **Orders.** Draft, Ready for Corporate, Sent to Corporate, and Processed, with totals and PV. Open an order to edit, duplicate, delete, or change status.
- **Send to corporate.** Download a CSV, copy an email summary, or open it in the rep's email app. Then mark the selected orders sent.
- **Catalog and settings.** Update prices when corporate publishes a new list. Save a default rep name and the corporate processing email.

Email is not sent by the server. Open in email hands the message to the mail app on the phone. Customer email is optional.

The seeded catalog is the US list effective October 12, 2026 (PL-US-1026): 31 single products, the scanner, 5 starter packs, and 34 Shopify bundles.
