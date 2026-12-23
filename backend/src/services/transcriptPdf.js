import fs from "node:fs/promises";
import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";

export async function transcriptPdf(snapshot) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(await fs.readFile(new URL("../../assets/DejaVuSans.ttf", import.meta.url)));
  const dark = rgb(.03, .17, .25);
  let page, y;
  function newPage() {
    page = doc.addPage([595, 842]); y = 790;
    page.drawText("Unique College of Health Science and Technology", { x: 48, y, size: 14, font, color: dark });
    y -= 23; page.drawText("Private academic transcript • published results snapshot", { x: 48, y, size: 10, font, color: dark }); y -= 24;
  }
  function line(text, size = 10) {
    // Wrap at glyph boundaries, including long unbroken user-configured strings.
    let current = "";
    const write = (part) => {
      if (!page || y < 65) newPage();
      page.drawText(part, { x: 48, y, size, font, color: dark }); y -= size + 7;
    };
    for (const char of String(text).replace(/[\r\n\t]+/g, " ")) {
      if (font.widthOfTextAtSize(current + char, size) > 499) { write(current); current = char; }
      else current += char;
    }
    write(current);
  }
  newPage();
  line("Student: " + snapshot.student.name, 12);
  line("Student number: " + (snapshot.student.number || "Not assigned"));
  line("Programme: " + snapshot.programme);
  line("Request reference: " + snapshot.reference);
  line("Issued (Nigeria): " + new Date(snapshot.issuedAt).toLocaleString("en-NG", { timeZone: "Africa/Lagos" }));
  line("Only published, approved registration results; this is not a certificate of graduation.");
  for (const term of snapshot.terms) {
    y -= 8;
    line(term.session + " | " + term.level + " | Semester " + term.semester, 12);
    for (const row of snapshot.rows.filter(row => row.enrolmentId === term.enrolmentId && row.semester === term.semester)) {
      line(row.code + " — " + row.title + " | " + row.creditUnits + " units | " + row.score.toFixed(2) + "/100 | " + (row.grade ? row.grade.label + " (" + row.grade.points + " points)" : "Grade not configured") + (row.corrected ? " | Amended" : ""));
    }
    if (term.pendingCount) line(term.pendingCount + " approved registered course(s) awaiting published results.");
    line(term.gpa.value == null ? "GPA unavailable: " + term.gpa.reason : "GPA: " + term.gpa.value.toFixed(2) + " / " + term.gpa.scaleMax);
  }
  line(snapshot.cgpa.value == null ? "CGPA unavailable: " + snapshot.cgpa.reason : "CGPA: " + snapshot.cgpa.value.toFixed(2) + " / " + snapshot.cgpa.scaleMax, 12);
  for (const [index, sheet] of doc.getPages().entries()) sheet.drawText("Private student copy • Page " + (index + 1) + " of " + doc.getPageCount(), { x: 48, y: 35, font, size: 8 });
  return doc.save();
}
