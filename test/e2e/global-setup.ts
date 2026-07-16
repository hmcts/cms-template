import { execFile } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(here, "../..");

/**
 * Playwright global setup for the full-stack E2E run. Imports the CCD case-type
 * definition into the local definition/data store so the jurisdiction + case
 * type exist — without this, XUI's Create Case shows no jurisdiction and the
 * `ext:createCase` decentralised event can't be created. Reuses the canonical
 * import script (scripts/import-ccd-definition.sh) so there's one import path.
 *
 * Requires `yarn deps:up` (CCD + IDAM sim + S2S) to be running; a failure here
 * fails the suite early with the script's own diagnostics.
 */
export default async function globalSetup(): Promise<void> {
  const script = path.join(REPO_ROOT, "scripts", "import-ccd-definition.sh");
  process.stdout.write("[e2e global-setup] importing CCD definition…\n");
  try {
    const { stdout } = await execFileAsync("bash", [script], { cwd: REPO_ROOT });
    const lastLine = stdout.trimEnd().split("\n").at(-1) ?? "";
    process.stdout.write(`[e2e global-setup] CCD import: ${lastLine}\n`);
  } catch (err) {
    const e = err as { stdout?: string; stderr?: string; message: string };
    process.stderr.write(`[e2e global-setup] CCD import failed:\n${e.stderr || e.stdout || e.message}\n`);
    throw new Error("CCD definition import failed — is the stack up (yarn deps:up)?");
  }
}
