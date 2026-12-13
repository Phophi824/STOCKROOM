# Architecture

## Overview
```
Browser (index.html, style.css, script.js)
   |
   |-- Supabase Auth ........... sign-in, sessions
   |-- Supabase Postgres ....... products, contacts, drivers, shipments, staff, settings
   |       Row Level Security decides who can read or change each row
   |-- Supabase Storage ........ private "reports" bucket for PDFs
   |-- Edge Function send-report
           |-- Resend ......... sends the email with the PDF attached
```

## Who can do what
| Role | Access |
|---|---|
| owner, manager | All company and client data. Can switch emergency access on or off. |
| emergency | Same access, but only while emergency access is switched on. |
| anyone else | Nothing. |

The check is the database function `is_allowed()`. Every table's security rule calls it.

## Save and email flow
1. The page builds the PDF in the browser (jsPDF).
2. The page uploads the PDF to the private `reports` bucket and records a row in `reports`.
3. The page calls the `send-report` Edge Function with the signed-in user's token.
4. The function checks the user is signed in and allowed.
5. The function reads the contact and manager emails from the database, never from the page.
6. The function sends one email to the contact with managers copied, then logs the send.

## Key decisions
- **Rules in the database, not the page.** The page hides things for convenience, but the database enforces access.
- **Server-side email.** The email provider's secret key lives only in Supabase secrets.
- **Triggers for history.** Shipment status changes are logged by the database itself.
- **Demo mode.** Runs entirely in memory with sample data, and never touches the real database.

## Known limits
- Email is in Resend's test mode until a domain is verified.
- Single company only. A multi-company design exists as a separate plan.
- No automated tests yet.