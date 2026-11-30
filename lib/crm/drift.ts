// Drift check for the hand-kept copies of lead_crm rules (build plan ground
// rule 4). lib/crm/sources.json lists each copy and the lead_crm file(s) it
// came from, with a fingerprint of each original taken when the copy was last
// brought in step. The check compares those fingerprints with a lead_crm
// checkout: a changed original means the copy may need the same change.
//
// A fingerprint says "the original changed", never "the copy is wrong". The
// copies are adapted (imports differ, parts are left out), so they can't be
// compared line by line. After you port a change, run the script with
// --update to record the new fingerprint.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export type Source = { path: string; sha256: string };
export type Entry = { copy: string; originals: Source[] };
export type Manifest = { crmCommit: string; entries: Entry[] };

// Line endings and trailing spaces never count as a change.
export function fingerprint(text: string): string {
  const norm = text
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.replace(/[ \t]+$/, ""))
    .join("\n")
    .trimEnd();
  return createHash("sha256").update(norm).digest("hex");
}

export type Finding =
  | { kind: "changed"; copy: string; original: string }
  | { kind: "missing"; copy: string; original: string };

// Compare every original in the manifest with the checkout at crmDir.
export async function findDrift(
  manifest: Manifest,
  crmDir: string,
): Promise<Finding[]> {
  const out: Finding[] = [];
  for (const e of manifest.entries) {
    for (const o of e.originals) {
      let text: string;
      try {
        text = await readFile(join(crmDir, o.path), "utf8");
      } catch {
        out.push({ kind: "missing", copy: e.copy, original: o.path });
        continue;
      }
      if (fingerprint(text) !== o.sha256) {
        out.push({ kind: "changed", copy: e.copy, original: o.path });
      }
    }
  }
  return out;
}

// Re-read every original and store its current fingerprint.
export async function refreshManifest(
  manifest: Manifest,
  crmDir: string,
  crmCommit: string,
): Promise<Manifest> {
  const entries: Entry[] = [];
  for (const e of manifest.entries) {
    const originals: Source[] = [];
    for (const o of e.originals) {
      const text = await readFile(join(crmDir, o.path), "utf8");
      originals.push({ path: o.path, sha256: fingerprint(text) });
    }
    entries.push({ copy: e.copy, originals });
  }
  return { crmCommit, entries };
}
