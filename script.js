// Public values only. The security comes from the Row Level Security rules in the database.
const SUPABASE_URL = "https://spyhkepxkwpzsrisbpxo.supabase.co";
const SUPABASE_KEY = "sb_publishable_6rikTmzTVfPK9H3hrE7m1w_XJl7dMF5";
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

let products = [], contacts = [], role = null;
const demo = { on: false, products: [], contacts: [], drivers: [], shipments: [], events: [] };
let sortKey = "name", sortDir = 1, query = "", lowOnly = false;

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const money = (v) => new Intl.NumberFormat("en-ZA", { style: "currency", currency: "ZAR" }).format(v);
const isLow = (p) => p.qty <= p.min_qty;
const say = (id, text, kind = "") => { const el = $(id); el.textContent = text; el.className = "msg " + kind; };

/* ---------- Sign in / out ---------- */
$("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  say("lMsg", "");
  const { error } = await sb.auth.signInWithPassword({ email: $("lEmail").value.trim(), password: $("lPass").value });
  if (error) return say("lMsg", "Wrong email or password.", "err");
  $("lPass").value = "";
  boot();
});

async function signOut() {
  await sb.auth.signOut();
  demo.on = false;
  products = []; contacts = []; role = null;
  show("login");
}
$("out").onclick = signOut;
$("dOut").onclick = signOut;

function show(which) {
  $("login").hidden = which !== "login";
  $("denied").hidden = which !== "denied";
  $("app").hidden = which !== "app";
  $("top").hidden = which !== "app";
}

async function boot() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return show("login");

  const { data: allowed, error: allowErr } = await sb.rpc("is_allowed");
  const { data: me, error: staffErr } = await sb.from("staff").select("role").maybeSingle();
  role = me?.role ?? null;

  if (allowed !== true) {
    $("dMsg").textContent = role === "emergency"
      ? "Emergency access is switched off. Ask an owner or manager to switch it on."
      : "This account is not authorised to view this data." +
        (allowErr || staffErr ? " (" + (allowErr || staffErr).message + ")" : "");
    return show("denied");
  }

  $("who").textContent = `${session.user.email} (${role})`;
  const isManager = role === "owner" || role === "manager";
  $("emWrap").hidden = !isManager;
  if (isManager) {
    const { data: s } = await sb.from("settings").select("emergency_enabled").eq("id", 1).single();
    $("emToggle").checked = !!s?.emergency_enabled;
  }
  $("reportsCard").hidden = false;
  show("app");
  await Promise.all([loadProducts(), loadContacts(), loadReports(), loadDrivers(), loadShipments()]);
}

$("emToggle").addEventListener("change", async (e) => {
  const { error } = await sb.from("settings").update({ emergency_enabled: e.target.checked }).eq("id", 1);
  if (error) { e.target.checked = !e.target.checked; alert("Could not change emergency access."); }
});

/* ---------- Products ---------- */
async function loadProducts() {
  const { data, error } = await dbList("products");
  if (error) return say("pMsg", "Could not load products.", "err");
  products = data;
  renderProducts();
}

function renderProducts() {
  $("sCount").textContent = products.length;
  $("sValue").textContent = money(products.reduce((s, p) => s + p.qty * Number(p.price), 0));
  $("sLow").textContent = products.filter(isLow).length;

  const rows = products
    .filter((p) => (p.name + " " + (p.sku || "")).toLowerCase().includes(query) && (!lowOnly || isLow(p)))
    .sort((a, b) => {
      const x = a[sortKey] ?? "", y = b[sortKey] ?? "";
      return (typeof x === "string" ? x.localeCompare(y) : x - y) * sortDir;
    });

  $("empty").hidden = rows.length > 0;
  $("rows").innerHTML = rows.map((p) => `
    <tr class="${isLow(p) ? "low" : ""}">
      <td>${esc(p.name)}${isLow(p) ? '<span class="tag">Reorder</span>' : ""}</td>
      <td>${esc(p.sku || "-")}</td>
      <td class="n">${p.qty}</td>
      <td class="n">${p.min_qty}</td>
      <td class="n">${money(p.price)}</td>
      <td class="act">
        <button data-act="dec" data-id="${p.id}" aria-label="Remove one ${esc(p.name)}">−</button>
        <button data-act="inc" data-id="${p.id}" aria-label="Add one ${esc(p.name)}">+</button>
        <button class="del" data-act="del" data-id="${p.id}" aria-label="Delete ${esc(p.name)}">Delete</button>
      </td>
    </tr>`).join("");
}

$("addForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const row = {
    name: $("fName").value.trim(),
    sku: $("fSku").value.trim() || null,
    qty: Math.max(0, parseInt($("fQty").value, 10) || 0),
    min_qty: Math.max(0, parseInt($("fMin").value, 10) || 0),
    price: Math.max(0, parseFloat($("fPrice").value) || 0),
  };
  const { error } = await dbAdd("products", row);
  if (error) return say("pMsg", "Could not add the product.", "err");
  e.target.reset();
  $("fQty").value = 0; $("fMin").value = 5; $("fPrice").value = 0;
  say("pMsg", "Product added.", "ok");
  loadProducts();
});

$("rows").addEventListener("click", async (e) => {
  const { act, id } = e.target.dataset;
  const p = products.find((x) => x.id === id);
  if (!act || !p) return;
  let error;
  if (act === "del") {
    if (!confirm(`Delete "${p.name}"?`)) return;
    ({ error } = await dbDel("products", id));
  } else {
    const qty = Math.max(0, p.qty + (act === "inc" ? 1 : -1));
    ({ error } = await dbSet("products", id, { qty }));
  }
  if (error) return say("pMsg", "That change could not be saved.", "err");
  loadProducts();
});

document.querySelectorAll("[data-sort]").forEach((b) =>
  b.addEventListener("click", () => {
    sortDir = sortKey === b.dataset.sort ? -sortDir : 1;
    sortKey = b.dataset.sort;
    renderProducts();
  })
);
$("search").addEventListener("input", (e) => { query = e.target.value.toLowerCase(); renderProducts(); });
$("lowOnly").addEventListener("change", (e) => { lowOnly = e.target.checked; renderProducts(); });

$("export").addEventListener("click", () => {
  const cell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const lines = [["Product", "SKU", "In stock", "Reorder at", "Price"].join(",")]
    .concat(products.map((p) => [p.name, p.sku, p.qty, p.min_qty, p.price].map(cell).join(",")));
  const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url; a.download = "stockroom-inventory.csv"; a.click();
  URL.revokeObjectURL(url);
});

/* ---------- Contacts ---------- */
async function loadContacts() {
  const { data, error } = await dbList("contacts", "name");
  if (error) return say("cMsg", "Could not load contacts.", "err");
  contacts = data;
  $("contactRows").innerHTML = contacts.map((c) => `
    <tr><td>${esc(c.name)}<span class="tag">${esc(c.type)}</span></td><td>${esc(c.email)}</td>
    <td class="act"><button type="button" class="del" data-cdel="${c.id}">Delete</button></td></tr>`).join("");
  $("sendTo").innerHTML = contacts.length
    ? contacts.map((c) => `<option value="${c.id}">${esc(c.name)} (${esc(c.type)})</option>`).join("")
    : '<option value="">Add a contact first</option>';
  fillShipSelects(); renderShipments();
}

$("contactForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const { error } = await dbAdd("contacts", {
    name: $("cName").value.trim(), email: $("cEmail").value.trim(), type: $("cType").value,
  });
  if (error) return say("cMsg", "Could not add the contact.", "err");
  $("cName").value = ""; $("cEmail").value = "";
  say("cMsg", "Contact added.", "ok");
  loadContacts();
});

$("contactRows").addEventListener("click", async (e) => {
  const id = e.target.dataset.cdel;
  if (!id || !confirm("Delete this contact?")) return;
  const { error } = await dbDel("contacts", id);
  if (error) return say("cMsg", "Could not delete the contact.", "err");
  loadContacts();
});

/* ---------- PDF and email ---------- */
const rand = (v) => "R " + Number(v).toFixed(2);

function buildPdf(contact) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();
  const supplier = contact.type === "supplier";
  const head = supplier ? ["Product", "SKU", "In stock", "Order qty"] : ["Product", "SKU", "In stock", "Price"];
  const rows = supplier
    ? products.filter(isLow).map((p) => [p.name, p.sku || "-", p.qty, Math.max(p.min_qty * 2 - p.qty, 1)])
    : products.map((p) => [p.name, p.sku || "-", p.qty, rand(p.price)]);
  const x = [14, 100, 135, 165];

  doc.setFontSize(18);
  doc.text(supplier ? "Reorder request" : "Stock report", 14, 20);
  doc.setFontSize(10);
  doc.text(`Prepared for: ${contact.name}`, 14, 28);
  doc.text(`Date: ${new Date().toLocaleDateString("en-ZA")}`, 14, 33);

  let y = 45;
  doc.setFont(undefined, "bold");
  head.forEach((h, i) => doc.text(h, x[i], y));
  doc.setFont(undefined, "normal");
  y += 7;
  if (!rows.length) doc.text("Nothing to reorder right now.", 14, y);
  rows.forEach((r) => {
    if (y > 275) { doc.addPage(); y = 20; }
    r.forEach((c, i) => doc.text(String(c).slice(0, 42), x[i], y));
    y += 7;
  });
  return doc;
}

const chosenContact = () => contacts.find((c) => c.id === $("sendTo").value);

$("btnPdf").addEventListener("click", () => {
  const c = chosenContact();
  if (!c) return say("sMsg", "Choose a contact first.", "err");
  buildPdf(c).save(`stockroom-${c.type}-report.pdf`);
});

$("btnSend").addEventListener("click", async () => {
  const c = chosenContact();
  if (!c) return say("sMsg", "Choose a contact first.", "err");
  if (demo.on) return say("sMsg", "Cloud saving and email are switched off in the demo. Try Download PDF only.", "err");
  const kind = c.type === "supplier" ? "reorder_request" : "stock_report";
  $("btnSend").disabled = true;
  try {
    say("sMsg", "Creating the PDF...");
    const doc = buildPdf(c);
    const path = `${Date.now()}-${kind}.pdf`;

    say("sMsg", "Saving to cloud storage...");
    const up = await sb.storage.from("reports").upload(path, doc.output("blob"), { contentType: "application/pdf" });
    if (up.error) throw new Error("Could not save the PDF to cloud storage.");
    const rec = await sb.from("reports").insert({ kind, contact_id: c.id, pdf_path: path });
    if (rec.error) throw new Error("The PDF was uploaded, but it could not be added to the reports list: " + rec.error.message);
    loadReports();

    say("sMsg", "Emailing the contact and managers...");
    const { error } = await sb.functions.invoke("send-report", {
      body: { contactId: c.id, kind, pdfBase64: doc.output("datauristring").split("base64,")[1] },
    });
    if (error) {
      let detail = "The email could not be sent.";
      try { detail = (await error.context.json()).error || detail; } catch (_) {}
      throw new Error(detail + " The PDF was saved to cloud storage.");
    }
    say("sMsg", "Done. The contact and the managers received the same email.", "ok");
    loadReports();
  } catch (err) {
    say("sMsg", err.message, "err");
  } finally {
    $("btnSend").disabled = false;
  }
});

/* ---------- Data helpers (real database, or in-memory sample data in demo mode) ---------- */
async function dbList(table, order) {
  if (demo.on) {
    const rows = [...demo[table]];
    if (order) rows.sort((a, b) => String(a[order]).localeCompare(String(b[order])));
    return { data: rows };
  }
  let q = sb.from(table).select("*");
  if (order) q = q.order(order);
  return q;
}
async function dbAdd(table, row) {
  if (demo.on) { const rec = { id: "d" + Math.random().toString(36).slice(2), ...row }; demo[table].push(rec); return { data: rec }; }
  return sb.from(table).insert(row);
}
async function dbSet(table, id, patch) {
  if (demo.on) { Object.assign(demo[table].find((r) => r.id === id), patch); return {}; }
  return sb.from(table).update(patch).eq("id", id);
}
async function dbDel(table, id) {
  if (demo.on) { demo[table] = demo[table].filter((r) => r.id !== id); return {}; }
  return sb.from(table).delete().eq("id", id);
}

/* ---------- Saved reports ---------- */
async function loadReports() {
  const { data, error } = await sb.from("reports")
    .select("id,kind,pdf_path,created_at,contacts(name)")
    .order("created_at", { ascending: false }).limit(20);
  if (error) return say("rMsg", "Could not load saved reports.", "err");
  $("rEmpty").hidden = data.length > 0;
  $("reportRows").innerHTML = data.map((r) => `
    <tr><td>${{ reorder_request: "Reorder request", delivery_note: "Delivery note" }[r.kind] || "Stock report"}</td>
    <td>${esc(r.contacts?.name || "(deleted contact)")}</td>
    <td>${new Date(r.created_at).toLocaleString("en-ZA")}</td>
    <td class="act"><button type="button" data-open="${esc(r.pdf_path)}">Download</button></td></tr>`).join("");
}

$("reportRows").addEventListener("click", async (e) => {
  const path = e.target.dataset.open;
  if (!path) return;
  const { data, error } = await sb.storage.from("reports").download(path);
  if (error) return say("rMsg", "Could not download that PDF.", "err");
  const url = URL.createObjectURL(data);
  const a = document.createElement("a");
  a.href = url; a.download = path; a.click();
  URL.revokeObjectURL(url);
});

/* ---------- Demo mode: sample data only, nothing is saved or sent ---------- */
function startDemo() {
  demo.on = true; role = "demo";
  demo.products = [
    { id: "p1", name: "A4 paper (ream)", sku: "PAP-001", qty: 42, min_qty: 20, price: 85 },
    { id: "p2", name: "Printer ink, black", sku: "INK-002", qty: 3, min_qty: 5, price: 420 },
    { id: "p3", name: "Stapler", sku: "OFF-003", qty: 12, min_qty: 4, price: 65 },
    { id: "p4", name: "Box files", sku: "OFF-004", qty: 8, min_qty: 10, price: 38 },
    { id: "p5", name: "Coffee beans 1kg", sku: "KIT-005", qty: 6, min_qty: 6, price: 210 },
  ];
  demo.contacts = [
    { id: "c1", name: "Acme Hardware", email: "orders@acme.example", type: "customer" },
    { id: "c2", name: "Cape Office Supplies", email: "sales@capeoffice.example", type: "supplier" },
  ];
  $("who").textContent = "Demo mode: sample data, nothing is saved or sent";
  $("emWrap").hidden = true;
  $("reportsCard").hidden = true;
  show("app");
  demo.drivers = [
    { id: "d1", name: "Sipho Mokoena", phone: "082 000 0000", vehicle: "8-ton truck, CA 123-456" },
    { id: "d2", name: "Lerato Dube", phone: "083 000 0000", vehicle: "Panel van, GP 987-654" },
  ];
  demo.shipments = [
    { id: "s1", ref: "SH-1001", contact_id: "c1", origin: "Johannesburg", destination: "Polokwane", status: "in_transit", driver_id: "d1" },
    { id: "s2", ref: "SH-1002", contact_id: "c1", origin: "Pretoria", destination: "Musina", status: "booked", driver_id: "d2" },
  ];
  demo.events = [
    { shipment_id: "s1", status: "booked", changed_at: new Date(Date.now() - 86400000).toISOString() },
    { shipment_id: "s1", status: "in_transit", changed_at: new Date().toISOString() },
    { shipment_id: "s2", status: "booked", changed_at: new Date().toISOString() },
  ];
  loadProducts(); loadContacts(); loadDrivers(); loadShipments();
}
$("demoBtn").onclick = startDemo;

/* ---------- Logistics: drivers, shipments, delivery notes ---------- */
let shipments = [], drivers = [];
const STATUS = { booked: "Booked", in_transit: "In transit", delivered: "Delivered", delayed: "Delayed" };
const customers = () => contacts.filter((c) => c.type === "customer");

function fillShipSelects() {
  $("shCust").innerHTML = customers().length
    ? customers().map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("")
    : '<option value="">Add a customer first</option>';
  $("shDriver").innerHTML = '<option value="">No driver yet</option>' +
    drivers.map((d) => `<option value="${d.id}">${esc(d.name)}</option>`).join("");
}

async function loadDrivers() {
  const { data, error } = await dbList("drivers", "name");
  if (error) return say("drvMsg", "Could not load drivers.", "err");
  drivers = data;
  $("driverRows").innerHTML = drivers.map((d) => `
    <tr><td>${esc(d.name)}</td><td>${esc(d.phone || "-")}</td><td>${esc(d.vehicle || "-")}</td>
    <td class="act"><button type="button" class="del" data-ddel="${d.id}">Delete</button></td></tr>`).join("");
  fillShipSelects(); renderShipments();
}

async function loadShipments() {
  const { data, error } = await dbList("shipments", "ref");
  if (error) return say("shMsg", "Could not load shipments.", "err");
  shipments = data;
  renderShipments();
}

function renderShipments() {
  $("shEmpty").hidden = shipments.length > 0;
  $("shipRows").innerHTML = shipments.map((s) => {
    const c = contacts.find((x) => x.id === s.contact_id);
    const d = drivers.find((x) => x.id === s.driver_id);
    const options = Object.entries(STATUS)
      .map(([k, v]) => `<option value="${k}"${k === s.status ? " selected" : ""}>${v}</option>`).join("");
    return `<tr><td>${esc(s.ref)}</td><td>${esc(c ? c.name : "-")}</td>
      <td>${esc(s.origin)} → ${esc(s.destination)}</td><td>${esc(d ? d.name : "-")}</td>
      <td><select data-status="${s.id}" aria-label="Status for ${esc(s.ref)}">${options}</select></td>
      <td class="act"><button type="button" data-hist="${s.id}">History</button>
      <button type="button" data-note="${s.id}">Note PDF</button>
      <button type="button" data-mail="${s.id}">Email note</button></td></tr>`;
  }).join("");
}

$("driverForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const { error } = await dbAdd("drivers", {
    name: $("dName").value.trim(), phone: $("dPhone").value.trim() || null, vehicle: $("dVeh").value.trim() || null,
  });
  if (error) return say("drvMsg", "Could not add the driver.", "err");
  e.target.reset();
  say("drvMsg", "Driver added.", "ok");
  loadDrivers();
});

$("driverRows").addEventListener("click", async (e) => {
  const id = e.target.dataset.ddel;
  if (!id || !confirm("Delete this driver?")) return;
  const { error } = await dbDel("drivers", id);
  if (error) return say("drvMsg", "Could not delete the driver.", "err");
  loadDrivers(); loadShipments();
});

$("shipForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!$("shCust").value) return say("shMsg", "Add a customer in the contacts list first.", "err");
  const { data, error } = await dbAdd("shipments", {
    ref: $("shRef").value.trim(), contact_id: $("shCust").value,
    origin: $("shFrom").value.trim(), destination: $("shTo").value.trim(),
    driver_id: $("shDriver").value || null, status: "booked",
  });
  if (error) return say("shMsg", error.code === "23505" ? "That reference already exists." : "Could not add the shipment.", "err");
  if (demo.on) demo.events.push({ shipment_id: data.id, status: "booked", changed_at: new Date().toISOString() });
  $("shRef").value = ""; $("shFrom").value = ""; $("shTo").value = "";
  say("shMsg", "Shipment booked.", "ok");
  loadShipments();
});

$("shipRows").addEventListener("change", async (e) => {
  const id = e.target.dataset.status;
  if (!id) return;
  const status = e.target.value;
  const { error } = await dbSet("shipments", id, { status });
  if (error) { say("shMsg", "Could not update the status.", "err"); return loadShipments(); }
  if (demo.on) demo.events.push({ shipment_id: id, status, changed_at: new Date().toISOString() });
  say("shMsg", "Status updated.", "ok");
  loadShipments();
  if ($("histBox").dataset.id === id) showHistory(id);
});

$("shipRows").addEventListener("click", (e) => {
  const { hist, note, mail } = e.target.dataset;
  if (hist) return showHistory(hist);
  const s = shipments.find((x) => x.id === (note || mail));
  if (!s) return;
  if (note) return buildNotePdf(s).save(`delivery-note-${s.ref}.pdf`);
  if (mail) emailNote(s);
});

async function showHistory(id) {
  const s = shipments.find((x) => x.id === id);
  if (!s) return;
  const box = $("histBox");
  box.dataset.id = id;
  const { data, error } = demo.on
    ? { data: demo.events.filter((ev) => ev.shipment_id === id) }
    : await sb.from("shipment_events").select("status,changed_at").eq("shipment_id", id).order("changed_at");
  if (error) { box.textContent = "Could not load the history."; return; }
  box.innerHTML = `<h3>History for ${esc(s.ref)}</h3><ul>${data.map((ev) =>
    `<li>${esc(STATUS[ev.status] || ev.status)} <span class="mute">${new Date(ev.changed_at).toLocaleString("en-ZA")}</span></li>`).join("")}</ul>`;
}

function buildNotePdf(s) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();
  const c = contacts.find((x) => x.id === s.contact_id);
  const d = drivers.find((x) => x.id === s.driver_id);
  doc.setFontSize(18);
  doc.text("Delivery note", 14, 20);
  doc.setFontSize(11);
  const lines = [
    ["Reference", s.ref], ["Date", new Date().toLocaleDateString("en-ZA")],
    ["Customer", c ? c.name : "-"], ["From", s.origin], ["To", s.destination],
    ["Driver", d ? d.name : "Not assigned"], ["Vehicle", d?.vehicle || "-"], ["Status", STATUS[s.status]],
  ];
  let y = 34;
  lines.forEach(([k, v]) => {
    doc.setFont(undefined, "bold"); doc.text(k + ":", 14, y);
    doc.setFont(undefined, "normal"); doc.text(String(v).slice(0, 70), 50, y);
    y += 8;
  });
  y += 14; doc.text("Received by: ______________________", 14, y);
  y += 12; doc.text("Signature: ________________________", 14, y);
  y += 12; doc.text("Date: ____________________________", 14, y);
  return doc;
}

async function emailNote(s) {
  const c = contacts.find((x) => x.id === s.contact_id);
  if (!c) return say("shMsg", "This shipment has no customer to email.", "err");
  if (demo.on) return say("shMsg", "Cloud saving and email are switched off in the demo. Try Note PDF.", "err");
  try {
    say("shMsg", "Creating the delivery note...");
    const doc = buildNotePdf(s);
    const path = `${Date.now()}-delivery_note.pdf`;
    const up = await sb.storage.from("reports").upload(path, doc.output("blob"), { contentType: "application/pdf" });
    if (up.error) throw new Error("Could not save the PDF to cloud storage.");
    const rec = await sb.from("reports").insert({ kind: "delivery_note", contact_id: c.id, shipment_id: s.id, pdf_path: path });
    if (rec.error) throw new Error("The PDF was uploaded, but it could not be added to the reports list: " + rec.error.message);
    loadReports();

    say("shMsg", "Emailing the customer and managers...");
    const { error } = await sb.functions.invoke("send-report", {
      body: { contactId: c.id, kind: "delivery_note", shipmentRef: s.ref, pdfBase64: doc.output("datauristring").split("base64,")[1] },
    });
    if (error) {
      let detail = "The email could not be sent.";
      try { detail = (await error.context.json()).error || detail; } catch (_) {}
      throw new Error(detail + " The PDF was saved to cloud storage.");
    }
    say("shMsg", "Done. The customer and the managers received the same email.", "ok");
    loadReports();
  } catch (err) {
    say("shMsg", err.message, "err");
  }
}

boot();