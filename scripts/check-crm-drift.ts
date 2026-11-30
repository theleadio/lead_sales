// Do the lead_crm files that lib/crm (and a few other copies) came from still
// match what was copied? Read-only unless --update.
//
//   node scripts/check-crm-drift.ts --crm ../lead_crm            report; exit 1 on drift
//   node scripts/check-crm-drift.ts --crm ../lead_crm --update   record current fingerprints
//
// --update is for after you have ported the CRM change into the copy (or
// decided none is needed). It writes lib/crm/sources.json and nothing else.
import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { findDrift, refreshManifest, type Manifest } from "../lib/crm/drift.ts";

const MANIFEST = new URL("../lib/crm/sources.json", import.meta.url);

const args = process.argv.slice(2);
const flag = (n: string) => args.indexOf(n);
const ci = flag("--crm");
const crmArg = ci >= 0 ? args[ci + 1] : undefined;
if (!crmArg) {
  console.error(
    "Usage: check-crm-drift.ts --crm <path to lead_crm checkout> [--update]",
  );
  process.exit(2);
}
const crmDir = resolve(crmArg);

function commitOf(dir: string): string {
  try {
    return execFileSync("git", ["-C", dir, "rev-parse", "HEAD"], {
      encoding: "utf8",
    }).trim();
  } catch {
    return "unknown";
  }
}

const manifest = JSON.parse(await readFile(MANIFEST, "utf8")) as Manifest;

if (args.includes("--update")) {
  const next = await refreshManifest(manifest, crmDir, commitOf(crmDir));
  await writeFile(MANIFEST, JSON.stringify(next, null, 2) + "\n");
  console.log(
    `Fingerprints updated from lead_crm ${next.crmCommit.slice(0, 7)}.`,
  );
} else {
  const findings = await findDrift(manifest, crmDir);
  if (findings.length === 0) {
    console.log(
      `No drift: ${manifest.entries.length} copies match lead_crm as fingerprinted (${manifest.crmCommit.slice(0, 7)}).`,
    );
  } else {
    console.log(
      `${findings.length} lead_crm file(s) changed since the copy was last in step:`,
    );
    for (const f of findings) {
      console.log(
        `  ${f.kind === "missing" ? "MISSING" : "CHANGED"}  ${f.original}  ->  ${f.copy}`,
      );
    }
    console.log(
      "Port the change into the copy, then run with --update. See lib/crm/README.md.",
    );
    process.exit(1);
  }
}
