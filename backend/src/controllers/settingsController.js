import { prisma } from "../config/prisma.js";
import { ok } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { admissionsPolicyKey, getAdmissionsPolicy, applicationClosingDateSchema } from "../services/admissionsPolicy.js";
import { z } from "zod";
import { acceptancePolicy, acceptancePolicyKey, acceptancePolicySchema } from "../services/acceptance.js";
import { auditedMutation } from "../services/audit.js";
import { documentsPolicyKey, screeningPolicyKey } from "../services/admissionDocuments.js";
import { readSchoolSettings, schoolSettingGroup, schoolSettingsPatchSchema, schoolSettingsSchema, schoolSettingKeys } from "../services/schoolSettings.js";

import { currentAcademicSessionKey,currentAcademicSemesterKey,semesterPeriodPrefix } from "../services/currentAcademicSession.js";
import { publicProgrammeCatalogueKey } from "../services/publicProgrammeCatalogue.js";

export const readSchoolProfile = asyncHandler(async (req, res) => {
  res.set("Cache-Control", "no-store");
  ok(res, await readSchoolSettings(prisma));
});

export const readAcceptancePolicy = asyncHandler(async (req, res) => {
  res.set("Cache-Control", "no-store");
  ok(res, await acceptancePolicy(prisma));
});

export const saveAcceptancePolicy = asyncHandler(async (req, res) => {
  const policy = acceptancePolicySchema.parse(req.body);
  await auditedMutation(prisma, { actorId: req.user.id, action: "admissions.acceptance_fee_updated", targetType: "setting", targetId: acceptancePolicyKey }, (transaction) => transaction.siteSetting.upsert({
    where: { key: acceptancePolicyKey }, update: { value: JSON.stringify(policy), group: "admissions" }, create: { key: acceptancePolicyKey, value: JSON.stringify(policy), group: "admissions" }
  }));
  res.set("Cache-Control", "no-store");
  ok(res, policy, "Acceptance fee updated. Existing offers keep their quoted price.");
});

export const updateSchoolProfile = asyncHandler(async (req, res) => {
  const changes = schoolSettingsPatchSchema.parse(req.body);
  const profile = await auditedMutation(prisma, { actorId: req.user.id, action: "school.profile_updated", targetType: "setting", targetId: "school_profile" }, async (transaction) => {
    for (const [key, value] of Object.entries(changes)) {
      const group = schoolSettingGroup(key);
      await transaction.siteSetting.upsert({ where: { key }, update: { value, group }, create: { key, value, group } });
    }
    return readSchoolSettings(transaction);
  });
  res.set("Cache-Control", "no-store");
  ok(res, profile, "School details updated");
});

export const readAdmissionsPolicy = asyncHandler(async (req, res) => {
  res.set("Cache-Control", "no-store");
  ok(res, await getAdmissionsPolicy());
});

export const saveAdmissionsPolicy = asyncHandler(async (req, res) => {
  const policy = z.object({ open: z.boolean(), message: z.string().trim().min(5).max(500), closingDate: applicationClosingDateSchema.optional(), applicationFee: z.number().finite().min(0).max(10000000).multipleOf(0.01).nullable().default(null) })
    .refine((value) => !value.open || value.applicationFee !== null, { message: "Set the approved application fee before opening admissions", path: ["applicationFee"] })
    .parse(req.body);
  if (policy.closingDate === undefined) policy.closingDate = (await getAdmissionsPolicy()).closingDate;
  await auditedMutation(prisma, { actorId: req.user.id, action: policy.open ? "admissions.opened" : "admissions.closed", targetType: "setting" }, (transaction) => transaction.siteSetting.upsert({
    where: { key: admissionsPolicyKey },
    update: { value: JSON.stringify(policy), group: "admissions" },
    create: { key: admissionsPolicyKey, value: JSON.stringify(policy), group: "admissions" }
  }));
  ok(res, policy, "Admissions availability updated");
});

export const listSettings = asyncHandler(async (req, res) => {
  const settings = await prisma.siteSetting.findMany({ orderBy: [{ group: "asc" }, { key: "asc" }] });
  ok(res, settings);
});

export const upsertSetting = asyncHandler(async (req, res) => {
  req.body = z.object({ key: z.string().trim().min(1).max(100), value: z.string().max(10000), group: z.string().trim().max(100).optional() }).parse(req.body);
  if (([currentAcademicSessionKey,currentAcademicSemesterKey].includes(req.body.key)||req.body.key.startsWith(semesterPeriodPrefix))) return res.status(422).json({ success: false, message: "Use Academic setup to change the current session." });
  if (req.body.key === publicProgrammeCatalogueKey) return res.status(422).json({ success: false, message: "Use the public programme catalogue controls." });
  if ([admissionsPolicyKey, acceptancePolicyKey, documentsPolicyKey, screeningPolicyKey].includes(req.body.key)) return res.status(422).json({ success: false, message: "Use the admissions controls to update this setting" });
  if (schoolSettingKeys.includes(req.body.key)) req.body.value = schoolSettingsSchema.shape[req.body.key].parse(req.body.value);
  const setting = await auditedMutation(prisma, { actorId: req.user.id, action: "setting.updated", targetType: "setting" }, (transaction) => transaction.siteSetting.upsert({
    where: { key: req.body.key },
    update: { value: req.body.value, group: req.body.group || "general" },
    create: { key: req.body.key, value: req.body.value, group: req.body.group || "general" }
  }));
  ok(res, setting, "Setting saved");
});
