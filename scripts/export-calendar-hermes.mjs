import { readFileSync } from 'node:fs';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const allowedZones = new Set(['Asia/Seoul', 'UTC']);
const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const weekly = (job) => {
  if (job?.schedule?.kind !== 'cron' || typeof job.schedule.expr !== 'string') return null;
  const match = /^([0-5]?\d)\s+([01]?\d|2[0-3])\s+\*\s+\*\s+([0-7]|SUN|MON|TUE|WED|THU|FRI|SAT)$/i.exec(job.schedule.expr.trim());
  if (!match || Number(match[1]) > 59) return null;
  return { minute: Number(match[1]), hour: Number(match[2]), weekday: /^\d$/.test(match[3])
    ? Number(match[3]) % 7 : weekdays.findIndex((day) => day.toUpperCase() === match[3].toUpperCase()) };
};
const active = (job) => job?.enabled === true && job.state === 'scheduled';

function readJSON(path) {
  return JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
}

function approvedCatalog(catalog) {
  if (!Array.isArray(catalog) || catalog.length > 100) throw new Error();
  const sourceIds = new Set();
  const publicIds = new Set();
  for (const item of catalog) {
    if (!item || Object.keys(item).some((key) => !['job_id', 'id', 'title', 'description', 'source_timezone'].includes(key))
      || typeof item.job_id !== 'string' || !/^[a-f0-9]{12}$/.test(item.job_id)
      || typeof item.id !== 'string' || !uuid.test(item.id)
      || typeof item.title !== 'string' || item.title !== item.title.trim() || !item.title || [...item.title].length > 100
      || (item.description !== undefined && (typeof item.description !== 'string' || [...item.description].length > 500))
      || (item.source_timezone !== undefined && !allowedZones.has(item.source_timezone))
      || sourceIds.has(item.job_id) || publicIds.has(item.id)) throw new Error();
    sourceIds.add(item.job_id);
    publicIds.add(item.id);
  }
  return catalog;
}

function localParts(instant, zone) {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone, weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  return Object.fromEntries(formatter.formatToParts(instant).map(({ type, value }) => [type, value]));
}

function toPublicRow(job, approval) {
  const pattern = weekly(job);
  const zone = job.timezone ?? approval.source_timezone;
  if (!pattern || !allowedZones.has(zone) || job.repeat?.times !== null
    || typeof job.next_run_at !== 'string'
    || !/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:00(?:\.0+)?(?:Z|[+-]\d\d:\d\d)$/.test(job.next_run_at)) return null;
  const next = new Date(job.next_run_at);
  const day = job.next_run_at.slice(0, 10);
  const dayAsUtc = new Date(`${day}T00:00:00Z`);
  if (!Number.isFinite(next.getTime()) || !Number.isFinite(dayAsUtc.getTime())
    || dayAsUtc.toISOString().slice(0, 10) !== day || day.startsWith('0000-')) return null;
  const local = localParts(next, zone);
  if (Number(local.hour) !== pattern.hour || Number(local.minute) !== pattern.minute
    || weekdays.indexOf(local.weekday) !== pattern.weekday) return null;
  const kst = localParts(next, 'Asia/Seoul');
  return {
    id: approval.id, title: approval.title,
    ...(approval.description === undefined ? {} : { description: approval.description }),
    starts_on: `${kst.year.padStart(4, '0')}-${kst.month}-${kst.day}`,
    starts_at: `${kst.hour}:${kst.minute}`,
  };
}

function main([source, approvals, mode, ...extra]) {
  if (!source || !approvals || (mode !== undefined && mode !== '--snapshot') || extra.length) throw new Error();
  const store = readJSON(source);
  const catalog = approvedCatalog(readJSON(approvals));
  if (!Array.isArray(store?.jobs) || store.jobs.some((job) => !job || typeof job.id !== 'string')
    || new Set(store.jobs.map((job) => job.id)).size !== store.jobs.length) throw new Error();
  const jobs = new Map(store.jobs.map((job) => [job.id, job]));
  const snapshot = [];
  let missing = 0;
  let unsupported = 0;
  for (const approval of catalog) {
    const job = jobs.get(approval.job_id);
    if (!job) { missing++; continue; }
    // Do not publish paused/finished entries. Unknown state fails closed for the whole import.
    if (!active(job)) {
      if (job.enabled !== false || !['paused', 'completed', 'disabled'].includes(job.state)) unsupported++;
      continue;
    }
    const row = toPublicRow(job, approval);
    if (row) snapshot.push(row);
    else unsupported++;
  }
  if (mode === '--snapshot') {
    if (!catalog.length || missing || unsupported) throw new Error();
    process.stdout.write(`${JSON.stringify(snapshot.sort((a, b) => a.id.localeCompare(b.id)))}\n`);
  } else {
    // No titles (even approved ones), IDs, paths, timestamps or source errors in dry-run logs.
    const activeWeekly = store.jobs.filter((job) => active(job) && weekly(job));
    process.stdout.write(`${JSON.stringify({
      sourceRead: true,
      activeWeekly: activeWeekly.length,
      supportedWeekly: activeWeekly.filter((job) => toPublicRow(job, {})).length,
      approved: catalog.length, publishable: snapshot.length, missing, unsupported,
    })}\n`);
    if (missing || unsupported) process.exitCode = 1;
  }
}

try {
  main(process.argv.slice(2));
} catch {
  process.stderr.write('Calendar export refused: check source, approvals, and supported schedules locally.\n');
  process.exitCode = 1;
}
