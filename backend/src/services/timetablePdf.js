import fs from "node:fs/promises";
import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";

const day = d => new Date(d).toLocaleDateString("en-NG", { dateStyle: "full", timeZone: "Africa/Lagos" });
const time = d => new Date(d).toLocaleTimeString("en-NG", { hour: "numeric", minute: "2-digit", timeZone: "Africa/Lagos" });
export async function timetablePdf(meetings, from, to) {
  const document = await PDFDocument.create();
  document.registerFontkit(fontkit);
  const font = await document.embedFont(await fs.readFile(new URL("../../assets/DejaVuSans.ttf", import.meta.url)));
  let page, y;
  const navy = rgb(.04,.18,.27);
  function startPage() {
    page = document.addPage([595,842]); y = 790;
    page.drawText("Unique College | Published timetable", { x: 45, y, font, size: 15, color: navy }); y-=23;
    page.drawText("Nigeria time • " + day(from) + " to " + day(new Date(+new Date(to)-1)), { x: 45, y, font, size: 10 }); y-=24;
  }
  function line(text, size=10) {
    const chunks = [];
    let row = "";
    // Break long names and venue words safely without text extending off-page.
    for (const ch of String(text).normalize("NFKC").replace(/[\p{Cc}\p{Cf}]/gu, " ")) {
      if (row && font.widthOfTextAtSize(row+ch,size)>505) { chunks.push(row); row=""; }
      row+=ch;
    }
    chunks.push(row);
    for (const chunk of chunks) {
      if (y<55) startPage();
      page.drawText(chunk,{ x:45,y,font,size,color:navy }); y-=size+6;
    }
  }
  startPage();
  let previous="";
  for (const meeting of meetings) {
    if (y<112) startPage();
    const date=day(meeting.startsAt);
    if (date!==previous) { y-=8; line(date,12); previous=date; }
    line(time(meeting.startsAt)+" – "+time(meeting.endsAt)+" | "+meeting.course.code+" · "+meeting.course.title);
    line(meeting.course.department+" | "+meeting.course.programme+" | "+meeting.course.level+" · Semester "+meeting.course.semester);
    line(meeting.venue+" · "+meeting.lecturer+" · "+meeting.status); y-=8;
  }
  if (!meetings.length) line("No published classes in the selected dates.");
  return document.save();
}

export async function masterTimetablePdf(rules) {
  const document=await PDFDocument.create();
  document.registerFontkit(fontkit);
  const font=await document.embedFont(await fs.readFile(new URL("../../assets/DejaVuSans.ttf",import.meta.url)));
  const weekdays=["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"], navy=rgb(.04,.18,.27);
  let page,y;
  function startPage() {
    page=document.addPage([842,595]); y=550;
    page.drawText("Unique College | Official weekly timetable",{x:35,y,font,size:17,color:navy});y-=24;
    page.drawText("Repeating schedule • Nigeria time • Period and individual date exceptions may differ",{x:35,y,font,size:10});y-=25;
  }
  const line=(value,size=10)=>{
    let row="";
    const draw=()=>{if(y<35)startPage();page.drawText(row,{x:35,y,font,size,color:navy});y-=size+6;};
    for(const c of String(value).normalize("NFKC").replace(/[\p{Cc}\p{Cf}]/gu," ")) {if(row && font.widthOfTextAtSize(row+c,size)>770){draw();row="";}row+=c;}
    draw();
  };
  startPage();
  let priorDay=0;
  for(const item of rules) {
    if(y<110)startPage();
    if(priorDay!==item.weekday){line(weekdays[item.weekday-1],14);priorDay=item.weekday;}
    const mins=s=>Number(s.slice(0,2))*60+Number(s.slice(3)), duration=mins(item.endTime)-mins(item.startTime);
    line(item.startTime+" – "+item.endTime+" ("+duration+" min) | "+item.course.code+" · "+item.course.title+" | "+item.lecturer);
    line(item.course.department+" · "+item.course.programme+" · "+item.course.level+" · "+item.course.session+" · Semester "+item.course.semester);
    line(item.venue+" | "+item.firstDate+" through "+item.lastDate+" | "+item.status+(item.exceptions?" | "+item.exceptions+" upcoming date exceptions":"")); y-=5;
  }
  if(!rules.length)line("No published weekly timetable for this selection.");
  return document.save();
}
