import { createClient } from "npm:@supabase/supabase-js@2";
import { Resend } from "npm:resend@4";

// "*" is safe here because every request must carry a signed-in user's token.
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// Public value (same one used in the website). Used only if the platform does not provide its own.
const PUBLISHABLE_KEY = "sb_publishable_6rikTmzTVfPK9H3hrE7m1w_XJl7dMF5";

// Until you verify a domain in Resend, this test sender only delivers to your own Resend account email.
// After verifying, add a secret called FROM_EMAIL, for example: Stockroom <reports@yourdomain.com>
const FROM = Deno.env.get("FROM_EMAIL") ?? "Stockroom <onboarding@resend.dev>";

const KINDS: Record<string, { contactType: string; subject: string }> = {
  stock_report: { contactType: "customer", subject: "Your stock report" },
  delivery_note: { contactType: "customer", subject: "Delivery note" },
  reorder_request: { contactType: "supplier", subject: "Reorder request" },
};

const esc = (t: unknown) =>
  String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return reply(401, { error: "Sign in first." });

    // Acts AS the signed-in user, so the database security rules apply to every read below.
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY") ?? PUBLISHABLE_KEY,
      { global: { headers: { Authorization: authHeader } } },
    );

    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) return reply(401, { error: "Sign in first." });

    const { data: allowed } = await supabase.rpc("is_allowed");
    if (allowed !== true) return reply(403, { error: "Not authorised." });

    const { contactId, kind, pdfBase64, shipmentRef } = await req.json();
    const rule = KINDS[kind];
    if (!rule || typeof contactId !== "string" || typeof pdfBase64 !== "string" || pdfBase64.length > 7_000_000) {
      return reply(400, { error: "Invalid request." });
    }
    const ref = typeof shipmentRef === "string" ? shipmentRef.replace(/[^\w\- ]/g, "").slice(0, 40) : "";

    // Recipients come from the database, never from the browser.
    const { data: contact } = await supabase
      .from("contacts").select("name,email,type").eq("id", contactId).single();
    if (!contact) return reply(404, { error: "Contact not found." });
    if (contact.type !== rule.contactType) {
      return reply(400, { error: `This report must go to a ${rule.contactType}.` });
    }

    const { data: settings } = await supabase.from("settings").select("manager_emails").eq("id", 1).single();
    const managers: string[] = settings?.manager_emails ?? [];
    if (managers.length === 0) return reply(400, { error: "No manager emails are set." });

    // The contact and the managers all get the same message at the same moment.
    const cc = managers.filter((m) => m.toLowerCase() !== String(contact.email).toLowerCase());
    const resend = new Resend(Deno.env.get("RESEND_API_KEY")!);
    const { error } = await resend.emails.send({
      from: FROM,
      to: [contact.email],
      ...(cc.length ? { cc } : {}),
      subject: `${rule.subject}${ref ? " " + ref : ""} - ${new Date().toLocaleDateString("en-ZA")}`,
      html: `<p>Hello ${esc(contact.name)},</p>
             <p>Please find the attached ${esc(rule.subject.toLowerCase())}.</p>
             <p>The team has been copied on this message.</p>`,
      attachments: [{ filename: "stockroom-report.pdf", content: pdfBase64 }],
    });
    if (error) return reply(502, { error: "The email provider refused it: " + (error.message ?? "unknown reason") });

    // Logging must never stop a successful send from being reported.
    try {
      const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
      await admin.from("send_log").insert({ kind, contact_id: contactId, sent_by: userData.user.id });
    } catch (_) { /* ignore */ }

    return reply(200, { ok: true });
  } catch (_e) {
    return reply(500, { error: "Something went wrong." });
  }
});
