// Canonical live-events stream path — anchored to the repo root via this
// module's own location so a worker launched with ANY cwd (manually from
// .audit-work, scripts/, a temp dir) cannot strand events in a stray
// same-named file that tail-readers never see. E3-05.
// permit-server rotation watches this same file.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
export const EVENTS_PATH = process.env.PERMIT_EVENTS_PATH || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '.live-events.jsonl');
