// Explicit public field allowlist. An ended or disabled linked HOD never remains public.
export const publicLeadershipWhere = {
  isPublished: true,
  OR: [
    { group: { not: "Departmental HODs" }, appointmentId: null },
    { group: "Departmental HODs", appointmentId: null, legacyUnlinked: true },
    {
      group: "Departmental HODs",
      appointment: { is: {
        responsibility: "HOD", isActive: true,
        staff: { is: { role: "STAFF", isActive: true } },
        department: { is: { isActive: true } }
      } }
    }
  ]
};

export const leadershipAppointmentInclude = {
  appointment: { select: {
    id: true, responsibility: true, isActive: true,
    staff: { select: { id: true, name: true, isActive: true, role: true } },
    department: { select: { id: true, name: true, isActive: true } }
  } }
};

export function publicLeadershipProfile(profile) {
  return {
    id: profile.id, group: profile.group, name: profile.name,
    role: profile.appointment ? `HOD, ${profile.appointment.department.name}` : profile.role,
    image: profile.imagePath, summary: profile.summary, achievements: profile.achievements,
    welcome: profile.showWelcome ? { title: profile.welcomeTitle, label: profile.welcomeLabel, paragraphs: profile.welcomeParagraphs, points: profile.welcomePoints } : null
  };
}
