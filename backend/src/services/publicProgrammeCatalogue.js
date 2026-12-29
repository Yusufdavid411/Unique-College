import crypto from "node:crypto";
import { z } from "zod";

export const publicProgrammeCatalogueKey = "public_programme_catalogue_v1";

const generalRequirements =
  "Relevant O-Level credits including English, Mathematics, Biology, Chemistry, Physics, or related science subjects as applicable to the programme.";

const initialProgrammes = [
  {
    title: "Community Health Extension Workers (CHEW) ND",
    duration: "6 semesters",
    requirements: generalRequirements,
    summary:
      "National Diploma training for primary healthcare practice, community health service, prevention, and patient support."
  },
  {
    title: "Pharmacy Technician ND",
    duration: "6 semesters",
    requirements: generalRequirements,
    summary:
      "Training for pharmacy support practice, medicine handling, dispensing assistance, inventory, and patient-focused service."
  },
  {
    title: "Medical Laboratory Technician (MLT) ND",
    duration: "6 semesters",
    requirements: generalRequirements,
    summary:
      "Practical laboratory training for diagnostic support, specimen handling, basic analysis, and safe laboratory procedures."
  },
  {
    title: "Health Information Management (HIM) ND",
    duration: "6 semesters",
    requirements: generalRequirements,
    summary:
      "Training in health records, data handling, hospital information workflow, reporting, and digital health administration."
  },
  {
    title: "Public Health Science ND",
    duration: "6 semesters",
    requirements: generalRequirements,
    summary:
      "Public health training focused on prevention, health education, epidemiology basics, and community health systems."
  },
  {
    title: "Health Promotion Science ND",
    duration: "6 semesters",
    requirements: generalRequirements,
    summary:
      "Training for health awareness, behavior change communication, outreach planning, and community health promotion."
  },
  {
    title: "Artificial Intelligence in Healthcare System Management",
    duration: "Effective Next Year",
    requirements: generalRequirements,
    summary:
      "A future-focused programme introducing AI-supported healthcare administration, health data systems, digital decision support, and responsible technology use in healthcare management."
  }
];


const baseline = initialProgrammes.map((record, index) => ({
  ...record, id: "official-" + (index + 1), isPublished: true
}));
const fields = z.object({
  title: z.string().trim().min(2).max(200),
  summary: z.string().trim().min(5).max(4000),
  duration: z.string().trim().min(1).max(150),
  requirements: z.string().trim().min(5).max(6000),
  isPublished: z.boolean()
}).strict();
const identifier = z.union([z.string().regex(/^official-[1-7]$/), z.string().uuid()]);
const item = fields.extend({ id: identifier });
const catalogueSchema = z.object({ revision: z.number().int().nonnegative(), items: z.array(item).max(150) }).strict();
export const catalogueMutationSchema = fields.extend({ revision: z.number().int().nonnegative() });
export const catalogueIdSchema = identifier;

function failure(message, statusCode) { return Object.assign(new Error(message), { statusCode }); }

export async function readPublicProgrammeCatalogue(database) {
  const setting = await database.siteSetting.findUnique({ where: { key: publicProgrammeCatalogueKey }, select: { value: true } });
  if (!setting) return { revision: 0, items: baseline.map((record) => ({ ...record })) };
  return catalogueSchema.parse(JSON.parse(setting.value));
}

export async function savePublicProgramme(database, change, id = null) {
  const { revision, ...fields } = catalogueMutationSchema.parse(change);
  const current = await readPublicProgrammeCatalogue(database);
  if (current.revision !== revision) throw failure("The programme catalogue changed. Reload before editing again.", 409);
  if (id && !current.items.some((record) => record.id === id)) throw failure("Programme not found.", 404);
  if (current.items.some((record) => record.id !== id && record.title.toLowerCase() === fields.title.toLowerCase())) {
    throw failure("A programme with this title already exists. Edit the existing programme instead.", 409);
  }
  if (!id && current.items.length >= 150) throw failure("The public programme catalogue is full.", 422);
  const saved = { ...fields, id: id || crypto.randomUUID() };
  const next = catalogueSchema.parse({
    revision: revision + 1,
    items: id ? current.items.map((record) => record.id === id ? saved : record) : [...current.items, saved]
  });
  await database.siteSetting.upsert({
    where: { key: publicProgrammeCatalogueKey },
    update: { value: JSON.stringify(next), group: "public_content" },
    create: { key: publicProgrammeCatalogueKey, value: JSON.stringify(next), group: "public_content" }
  });
  return { ...next, savedId: saved.id };
}
