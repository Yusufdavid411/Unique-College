// Navigation is informational; each API independently authorizes its operation.
export function staffCapabilities(record) {
  const capabilities = record?.capabilities || {};
  const permissions = new Set(record?.user?.permissions || []);
  return {
    academic: Boolean(capabilities.academic),
    teaching: Boolean(capabilities.teaching),
    departmentStudents: Boolean(capabilities.departmentStudents),
    departmentStaff: Boolean(capabilities.departmentStaff),
    departmentTimetable: Boolean(capabilities.departmentTimetable),
    advising: Boolean(capabilities.advising && permissions.has("advisees.read")),
    admissions: permissions.has("applications.read"),
    screening: permissions.has("applications.read") && permissions.has("applications.review"),
    registry: permissions.has("students.read"),
    finance: permissions.has("school_fees.read"),
    announcements: permissions.has("announcements.manage"),
    reporting: Boolean(capabilities.departmentStudents)
  };
}
