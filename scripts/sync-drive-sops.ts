import { execSync } from "child_process";
import fs from "fs";
import path from "path";

const targetDir = path.resolve("data/sops");
if (!fs.existsSync(targetDir)) {
  fs.mkdirSync(targetDir, { recursive: true });
}

console.log("Fetching file list from Google Drive folder 1DUDjOTEmvyMRou1H6g2fAxk8NGUBMwTK...");
const raw = execSync("gdrive readonly ls 1DUDjOTEmvyMRou1H6g2fAxk8NGUBMwTK --max 100 --json", { encoding: "utf-8" });
const files = JSON.parse(raw);
console.log(`Found ${files.length} documents.`);

let downloaded = 0;
for (const file of files) {
  const safeName = file.name.replace(/[/\\?%*:|"<>]/g, "_");
  const destPath = path.join(targetDir, safeName);
  if (!fs.existsSync(destPath)) {
    console.log(`Downloading (${downloaded + 1}/${files.length}): ${file.name}`);
    try {
      execSync(`gdrive readonly download "${file.id}" --out "${destPath}"`, { stdio: "inherit" });
      downloaded++;
    } catch (e: any) {
      console.error(`Failed to download ${file.name}:`, e.message);
    }
  } else {
    console.log(`Already cached: ${safeName}`);
  }
}

console.log(`Completed sync! Downloaded ${downloaded} new files. Total files in data/sops: ${fs.readdirSync(targetDir).length}`);
