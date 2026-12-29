import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const uploadRoot = process.env.UPLOAD_ROOT
  ? path.resolve(process.env.UPLOAD_ROOT)
  : ["s3", "blob"].includes(process.env.STORAGE_PROVIDER) ? path.resolve(process.env.TMPDIR || process.env.TEMP || "/tmp", "unique-college-staging") : path.resolve(__dirname, "../../uploads");

export const uploadFolders = {
  applications: path.join(uploadRoot, "applications"),
  gallery: path.join(uploadRoot, "gallery"),
  leadership: path.join(uploadRoot, "leadership"),
  documents: path.join(uploadRoot, "documents"),
  profiles: path.join(uploadRoot, "profiles")
};

export function ensureUploadFolders() {
  Object.values(uploadFolders).forEach((folder) => {
    fs.mkdirSync(folder, { recursive: true });
  });
}
