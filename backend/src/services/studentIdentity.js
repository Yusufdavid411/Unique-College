export function studentCredentials(application) {
  const suffix = (application.applicationNumber || application.id).replace(/[^a-z0-9]/gi, "").slice(-7).toUpperCase();
  const year = new Date().getFullYear();
  const studentNumber = application.studentNumber || `${application.isTest ? "TEST" : "UCHK"}/${year}/${suffix}`;
  const portalUsername = `${application.isTest ? "TEST" : "UC"}${year}${suffix}`;
  const officialEmail = application.isTest ? null : `${portalUsername.toLowerCase()}@uniquecollegekwali.com`;
  return { studentNumber, portalUsername, officialEmail };
}
