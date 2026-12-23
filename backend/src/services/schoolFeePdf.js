import fs from "node:fs/promises";
import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";

const fontUrl = new URL("../../assets/DejaVuSans.ttf", import.meta.url);
const date = value => new Date(value).toLocaleDateString("en-NG", { timeZone: "Africa/Lagos", year: "numeric", month: "short", day: "numeric" });
const period = value => value === 0 ? "Whole academic session" : "Semester " + value;

export async function schoolFeePdf(invoice, payment) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(await fs.readFile(fontUrl), { subset: true });
  const supported = new Set(font.getCharacterSet());
  let page, y;
  function addPage() {
    page = doc.addPage([595, 842]); y = 792;
    page.drawRectangle({ x: 42, y: 807, width: 511, height: 5, color: rgb(.12,.25,.36) });
  }
  function write(text, size = 11, color = rgb(.09,.12,.16)) {
    const clean = [...String(text ?? "").replace(/\s+/g, " ")].map(c => supported.has(c.codePointAt(0)) ? c : "?").join("");
    let line = "";
    for (const char of clean) {
      if (font.widthOfTextAtSize(line + char, size) > 511) { draw(line); line = ""; }
      line += char;
    }
    draw(line);
    function draw(value) {
      if (y < 55) addPage();
      page.drawText(value, { x: 42, y, size, font, color }); y -= size + 7;
    }
  }
  addPage();
  write("UNIQUE COLLEGE OF HEALTH SCIENCE & TECHNOLOGY", 15);
  write(payment ? "SCHOOL FEE PAYMENT RECEIPT" : "SCHOOL FEE INVOICE", 15);
  if (payment?.mode === "test") write("DEMO PAYMENT — NO MONEY WAS COLLECTED", 13, rgb(.72,.05,.1));
  if (!payment) write("Invoice only — not proof of payment or academic clearance.", 10);
  write("Invoice reference: " + invoice.reference);
  write("Issued: " + date(invoice.issuedAt));
  write("Student: " + invoice.studentName + " (" + invoice.studentNumber + ")");
  write("Programme: " + invoice.programmeName);
  write("Department: " + invoice.departmentName);
  write("Academic year: " + invoice.sessionName + " • " + invoice.levelName);
  write(period(invoice.semester));
  write(invoice.title, 14);
  for (const line of invoice.lines) write(line.label + " — " + invoice.currency + " " + line.amount);
  write("Total invoice: " + invoice.currency + " " + invoice.amount, 13);
  if (payment) {
    write("Verified: " + date(payment.verifiedAt));
    write("Payment reference: " + payment.reference);
    write("Provider transaction ID: " + payment.providerTransactionId);
    write("Amount verified: " + payment.currency + " " + payment.amount, 13);
    write(payment.mode === "test" ? "This demonstration does not settle the real invoice." : "This receipt confirms the verified school-fee transaction only.");
  }
  write("Admission fees and academic eligibility are recorded separately.", 10);
  doc.setTitle(payment ? "Unique College school fee receipt" : "Unique College school fee invoice");
  return Buffer.from(await doc.save());
}
