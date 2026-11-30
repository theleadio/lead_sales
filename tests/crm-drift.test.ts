import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  findDrift,
  fingerprint,
  refreshManifest,
  type Manifest,
} from "../lib/crm/drift.ts";

const root = new URL("..", import.meta.url).pathname;

async function walk(dir: string, out: string[] = []): Promise<string[]> {
  for (const name of await readdir(join(root, dir))) {
    const rel = `${dir}/${name}`;
    if ((await stat(join(root, rel))).isDirectory()) await walk(rel, out);
    else if (rel.endsWith(".ts") || rel.endsWith(".tsx")) out.push(rel);
  }
  return out;
}

test("every file that says 'Copied from lead_crm' is listed in lib/crm/sources.json", async () => {
  const manifest = JSON.parse(
    await readFile(join(root, "lib/crm/sources.json"), "utf8"),
  ) as Manifest;
  const listed = new Set(manifest.entries.map((e) => e.copy));
  const copies: string[] = [];
  for (const f of await walk("lib")) {
    const head = (await readFile(join(root, f), "utf8"))
      .split("\n")
      .slice(0, 8)
      .join("\n");
    if (/^\/\/ Copied from lead_crm/m.test(head)) copies.push(f);
  }
  assert.ok(copies.length > 0);
  const missing = copies.filter((f) => !listed.has(f));
  assert.deepEqual(
    missing,
    [],
    `add to lib/crm/sources.json and run check-crm-drift.ts --update: ${missing.join(", ")}`,
  );
});

test("every manifest entry names an existing copy and well-formed fingerprints", async () => {
  const manifest = JSON.parse(
    await readFile(join(root, "lib/crm/sources.json"), "utf8"),
  ) as Manifest;
  for (const e of manifest.entries) {
    await stat(join(root, e.copy));
    assert.ok(e.originals.length > 0, e.copy);
    for (const o of e.originals)
      assert.match(o.sha256, /^[0-9a-f]{64}$/, o.path);
  }
});

test("fingerprint ignores line endings and trailing spaces, not content", () => {
  assert.equal(fingerprint("a\r\nb  \n"), fingerprint("a\nb"));
  assert.notEqual(fingerprint("a\nb"), fingerprint("a\nc"));
});

test("findDrift reports a changed and a missing original, and refresh clears it", async () => {
  const dir = await mkdtemp(join(tmpdir(), "crm-drift-"));
  await mkdir(join(dir, "lib"));
  await writeFile(join(dir, "lib/a.ts"), "one");
  await writeFile(join(dir, "lib/b.ts"), "two");
  const m: Manifest = {
    crmCommit: "x",
    entries: [
      {
        copy: "lib/crm/a.ts",
        originals: [
          { path: "lib/a.ts", sha256: fingerprint("one") },
          { path: "lib/b.ts", sha256: fingerprint("two") },
          { path: "lib/gone.ts", sha256: fingerprint("z") },
        ],
      },
    ],
  };
  assert.deepEqual(
    (await findDrift(m, dir)).map((f) => f.kind),
    ["missing"],
  );
  await writeFile(join(dir, "lib/a.ts"), "changed");
  const f = await findDrift(m, dir);
  assert.deepEqual(
    f.map((x) => `${x.kind}:${x.original}`),
    ["changed:lib/a.ts", "missing:lib/gone.ts"],
  );
  m.entries[0].originals.pop();
  const next = await refreshManifest(m, dir, "y");
  assert.deepEqual(await findDrift(next, dir), []);
});
