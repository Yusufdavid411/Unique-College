export const permissionKeys = Object.freeze([
  "applications.read", "applications.review", "applications.admit", "students.read", "students.manage", "academic.manage", "announcements.manage",
  "payments.verify", "school_fees.read", "school_fees.manage", "school_fees.approve", "school_fees.verify", "content.manage", "settings.manage", "roles.manage", "audit.read", "users.manage", "analytics.read", "advisees.read", "staff.assignments.manage", "screening.results.publish_early"
]);

export const roleInclude = { roleAssignments: { include: { role: true } } };

export function permissionsFor(user) {
  if (!user?.isActive) return [];
  if (user.role === "ADMIN") return [...permissionKeys];
  return [...new Set((user.roleAssignments || []).flatMap((assignment) => assignment.role.permissions))];
}

export function hasPermission(user, permission) {
  return permissionsFor(user).includes(permission);
}
