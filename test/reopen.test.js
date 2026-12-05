// apiReopenBM(): an Admin undoing a close made by mistake. The job must go
// back on the board, its repair record must leave the live sheet (or history
// keeps counting a repair that never happened), an archive must never be
// written to, and nobody but a real Admin may do any of it.
const stubs = require('./stubs');
stubs.install();
global.LockService = { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) };

const W = 20;
function reqRow(mt, status) {
  const r = new Array(W).fill('');
  r[0] = new Date(2026, 11, 5, 8); r[7] = mt; r[9] = 100; r[14] = status;
  r[16] = new Date(2026, 11, 5, 9); r[17] = 60;
  return r;
}
const REQ = [new Array(W).fill('h'),
  reqRow('AS-05122026-2', 'ปิดงาน'), reqRow('AS-05122026-3', 'กำลังซ่อม')];
const REP = [['MT Job No.', 'Date', 'Issue'],
  ['AS-05122026-1', '', 'a'], ['AS-05122026-2', '', 'b'], ['AS-05122026-2', '', 'dup']];
const ENC_REQ = [new Array(W).fill('h'), reqRow('05122026-7', 'ปิดงาน')];
const ENC_REP = [['MT Job No.']];
const ENC_ARCH = [['ประทับเวลา', 'MT job No.'], ['', '05122026-7']];
let USERS = [['Emp_ID', 'Name', 'Role', 'Line', 'PIN', 'Shift'],
  ['0001', 'แอดมิน', 'Admin', '', '1', 'A'], ['0002', 'ช่าง', 'Technician', '', '2', 'A']];

function sheetFor(rows) {
  return {
    getDataRange: () => ({ getValues: () => rows.map(r => r.slice()) }),
    getLastRow: () => rows.length,
    getMaxColumns: () => W,
    getLastColumn: () => Math.max.apply(null, rows.map(r => r.length)),
    deleteRow: (n) => rows.splice(n - 1, 1),
    getRange: (r, c, nr, nc) => ({
      getValue: () => rows[r - 1][c - 1],
      setValue: (v) => { rows[r - 1][c - 1] = v; },
      getValues: () => rows.slice(r - 1, r - 1 + (nr || 1)).map(x => x.slice(c - 1, c - 1 + (nc || 1)))
    })
  };
}
const SHEETS = {
  'Record แจ้งซ่อม ASSY': REQ, 'Record ซ่อม ASSY': REP,
  'Record แจ้งซ่อม H9': ENC_REQ, 'Record ซ่อม H9': ENC_REP, 'Record ซ่อม': ENC_ARCH,
  USERS: USERS, SESSIONS: [['Token', 'Emp_ID', 'Created', 'Expires']]
};
global.getSheet = (n) => SHEETS[n] ? sheetFor(SHEETS[n]) : null;
global.getSheetOrThrow = (n) => { const s = global.getSheet(n); if (!s) throw new Error('no sheet ' + n); return s; };

eval(stubs.loadCodeGs(['getSheet', 'getSheetOrThrow', 'ensureSheets']));

stubs.state.cache['sess_tok-admin'] = '0001';
stubs.state.cache['sess_tok-tech'] = '0002';
const ADMIN = { token: 'tok-admin' }, TECH = { token: 'tok-tech', role: 'Admin' };

let fails = 0;
function eq(actual, expected, label) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) { fails++; console.log('FAIL ' + label + '\n       got  ' + JSON.stringify(actual) + '\n       want ' + JSON.stringify(expected)); }
  else console.log('ok   ' + label);
}
function throws(fn, needle, label) {
  try { fn(); fails++; console.log('FAIL ' + label + ' (did not throw)'); }
  catch (e) {
    if (String(e.message).indexOf(needle) >= 0) console.log('ok   ' + label);
    else { fails++; console.log('FAIL ' + label + ' -> ' + e.message); }
  }
}

throws(() => apiReopenBM({ mtJob: 'AS-05122026-2' }, TECH), 'ไม่มีสิทธิ์',
  'a technician claiming role=Admin cannot reopen');
eq(REQ[1][14], 'ปิดงาน', '...and the job stays closed');

const res = apiReopenBM({ mtJob: 'AS-05122026-2' }, ADMIN);
eq(res.removedRecords, 2, 'admin reopen removes every repair row of the job');
eq(REP.map(r => r[0]), ['MT Job No.', 'AS-05122026-1'], 'other jobs\' repair rows are untouched');
eq([REQ[1][14], REQ[1][16], REQ[1][17], REQ[1][9]], ['กำลังซ่อม', '', '', 0],
  'request row goes back to กำลังซ่อม with finish time / downtime cleared');

throws(() => apiReopenBM({ mtJob: 'AS-05122026-3' }, ADMIN), 'ยังไม่ได้ปิด',
  'a job that is not closed cannot be reopened');
throws(() => apiReopenBM({ mtJob: '05122026-7' }, ADMIN), 'อ่านอย่างเดียว',
  'a job recorded only in the archive is refused');
eq([ENC_REQ[1][14], ENC_ARCH.length], ['ปิดงาน', 2], '...leaving both the job and the archive as they were');

console.log(fails ? fails + ' failure(s)' : 'all passed');
process.exit(fails ? 1 : 0);
