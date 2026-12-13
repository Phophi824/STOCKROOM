# Stockroom

An inventory and shipment tracker for small shops, offices and logistics businesses. Track stock, get warned when items run low, book shipments, and send PDF reports to customers and suppliers with managers copied on the same email.


**Live demo:**  https://phophi824.github.io/STOCKROOM/ (click **Try the demo with sample data**)

## 
screenshot 
<img width="1920" height="967" alt="Screenshot 2026-12-13 144342" src="https://github.com/user-attachments/assets/e822c4b1-904c-4d53-b825-48ec9f12d8a9" />

<img width="1920" height="972" alt="Screenshot 2026-12-13 144758" src="https://github.com/user-attachments/assets/47b5d610-13bb-4745-89e6-1389c3649970" />

<img width="1920" height="972" alt="Screenshot 2026-12-13 144859" src="https://github.com/user-attachments/assets/f009ffa2-d1c1-4c16-a61a-8be1450543fb" />

<img width="1920" height="966" alt="stockroom1" src="https://github.com/user-attachments/assets/2d62db20-88f6-4cfb-bd00-1b1909b56eab" />



## Features
- Staff sign-in with role-based access (Supabase Auth)
- Products saved in the cloud, with low-stock warnings based on a reorder level
- Search, sort and filter; CSV export
- Customers and suppliers list
- PDF stock reports for customers and reorder requests for suppliers
- PDFs saved to private cloud storage, with a saved reports list
- One email to the contact with managers copied, sent by a server-side function

## Logistics features
- Drivers and vehicles
- Shipments linked to a customer, route and driver
- Status tracking: Booked, In transit, Delivered, Delayed
- Status history recorded by a database trigger, so it cannot be skipped from the page
- Delivery note PDFs, downloadable or emailed to the customer

## How access works
- Only an owner and a manager can view or change company and client data.
- A third "emergency" user has no access until an owner or manager switches emergency access on.
- The rules are enforced in the database with Row Level Security (`supabase/schema.sql`), not in the page, so they cannot be bypassed from the browser.
- Recipients and manager emails are read from the database by the email function, so the page cannot make it email an arbitrary address.
- Only the public (publishable) Supabase key is used in the website code. Secret keys are never stored in this repo.

## Email status
Email runs through Resend in **test mode**: it works end to end, but Resend's sandbox only delivers to the account owner's address until a sending domain is verified. For production, verify a domain in Resend and set the `FROM_EMAIL` secret in Supabase.

## Try it locally (demo, no setup)
1. Download or clone this repo.
2. Open `index.html` in a browser (or use the Live Server extension in VS Code).
3. Click **Try the demo with sample data**. Nothing is saved or sent in demo mode.

## Set up your own backend
1. Create a free project at supabase.com.
2. In the **SQL Editor**, run `supabase/schema.sql`, then `supabase/logistics.sql`.
3. If you see "permission denied for table ...", also run:
   ```sql
   grant usage on schema public to anon, authenticated;
   grant select, insert, update, delete on all tables in schema public to authenticated;
   grant execute on all functions in schema public to authenticated;
   ```
4. Under **Authentication, Users**, create your users. Turn off public sign-ups.
5. Add people to the `staff` table (roles `owner`, `manager`, `emergency`) and set `manager_emails` in `settings`.
6. In `script.js`, replace `SUPABASE_URL` and `SUPABASE_KEY` with your project's URL and publishable key.
7. For email: create a Resend account and API key, deploy `supabase/functions/send-report/index.ts` as an Edge Function named `send-report`, and add the secret `RESEND_API_KEY`.

## Project structure
```
index.html, style.css, script.js     the website
supabase/schema.sql                  tables, security rules, storage bucket
supabase/logistics.sql               drivers, shipments, history trigger
supabase/functions/send-report/      email function
ARCHITECTURE.md                      how the pieces connect
```

## Built with
HTML, CSS and JavaScript. Supabase (Auth, Postgres, Storage, Edge Functions). jsPDF for PDF generation. Resend for email.

## What I learned
- Security rules belong in the database. Anything checked only in the browser can be bypassed.
- Using database triggers to keep tamper-proof history, such as shipment status changes.
- Keeping secret keys on the server and only publishable keys in the page.
- Reading real error messages and fixing permission, key and configuration problems.

## Roadmap
- [ ] Stock per warehouse location
- [ ] Edit existing products
- [ ] Automated tests for totals and report logic
- [ ] Multi-company version (design in progress)

## Status
A working prototype. It is not production-ready: it needs backups, more testing and a verified email domain before real use.

## Licence
MIT. See `LICENSE`.
