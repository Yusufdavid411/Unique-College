import { prisma } from "../config/prisma.js";
import { ok } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { z } from "zod";
import { readCurrentAcademicSession } from "../services/currentAcademicSession.js";

export const dashboardStats = asyncHandler(async (req, res) => {
  const {sessionId}=z.object({sessionId:z.string().uuid().optional()}).strict().parse(req.query);
  const session=sessionId?await prisma.academicSession.findUnique({where:{id:sessionId},select:{id:true,name:true}}):await readCurrentAcademicSession(prisma);
  if(sessionId&&!session)throw Object.assign(new Error("Academic session not found."),{statusCode:404});
  const normal={isTest:false,admissionSource:"APPLICATION"};
  const [unassignedApplications,newsItems,galleryItems,unreadMessages]=await Promise.all([
    prisma.application.count({where:{...normal,admissionSessionId:null}}),prisma.news.count(),prisma.gallery.count(),prisma.contactMessage.count({where:{isRead:false}})
  ]);
  const academic=session?await Promise.all([
    prisma.application.count({where:{...normal,admissionSessionId:session.id}}),
    prisma.application.count({where:{...normal,admissionSessionId:session.id,status:{in:["SUBMITTED","PENDING","REVIEWED"]},submittedAt:{not:null}}}),
    prisma.application.count({where:{...normal,admissionSessionId:session.id,status:"ACCEPTED"}}),
    prisma.application.count({where:{isTest:false,status:"ADMITTED",applicant:{is:{role:"STUDENT"}},OR:[{admissionSessionId:session.id},{studentProfile:{is:{enrolments:{some:{sessionId:session.id}}}}}]}}),
    prisma.payment.count({where:{isTest:false,status:"PENDING",application:{is:{...normal,admissionSessionId:session.id}}}})
  ]):[null,null,null,null,null];
  const [applications,pendingApplications,acceptedApplications,admittedStudents,pendingPayments]=academic;
  res.set("Cache-Control","no-store");
  ok(res,{session:session?{id:session.id,name:session.name}:null,unassignedApplications,applications,pendingApplications,acceptedApplications,admittedStudents,pendingPayments,newsItems,galleryItems,unreadMessages});
});
