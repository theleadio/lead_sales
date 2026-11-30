# lib/crm: copies of lead_crm rules

`lead_sales` writes CRM data directly in the shared database (build plan, ground rule 4, decided 4 Nov evening). So it must follow the same rules the CRM follows. These files are **copies** of `lead_crm` code. Each says where it came from.

- **Keep them in step.** When the rule changes in `lead_crm`, change it here too. `lib/crm/sources.json` lists every copy, the `lead_crm` file(s) it came from and a fingerprint of each original. `npm run crm:drift -- --crm ../lead_crm` lists originals that changed since; after porting the change (or deciding none is needed) run it again with `--update`. The `crm-drift` workflow runs it weekly when the `CRM_READ_TOKEN` secret is set. A new copy needs a line in the manifest (`tests/crm-drift.test.ts` fails without it).
- **The baseline is an assumption.** The fingerprints were first taken from `lead_crm` 76d8415 (30 Nov 2026) without comparing the copies line by line, so the first clean run only means no change since then.
- **Rules the database enforces apply to both apps automatically,** so they aren't copied here: seat triggers (migration 006), status history (009) and unique keys.
