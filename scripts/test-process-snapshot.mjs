import assert from 'node:assert/strict';
import { buildProcessSnapshot } from './lib/process-snapshot.mjs';

const records = [
  { ProcessId: 10, ParentProcessId: 1, Name: 'CCS Permit Server Host.exe', WorkingSetSize: 10, PrivatePageCount: 5, KernelModeTime: 0, UserModeTime: 0, CreationDate: '2026-12-01T00:00:00Z' },
  { ProcessId: 11, ParentProcessId: 10, Name: 'cmd.exe', CommandLine: 'cmd /c scripts/permit-server.mjs', WorkingSetSize: 10, PrivatePageCount: 5, KernelModeTime: 0, UserModeTime: 0 },
  { ProcessId: 12, ParentProcessId: 11, Name: 'CCS Permit Worker.exe', WorkingSetSize: 20, PrivatePageCount: 10, KernelModeTime: 0, UserModeTime: 0 },
  { ProcessId: 13, ParentProcessId: 12, Name: 'CCS Permit Worker.exe', WorkingSetSize: 30, PrivatePageCount: 15, KernelModeTime: 0, UserModeTime: 0 },
  { ProcessId: 14, ParentProcessId: 13, Name: 'devin.exe', CommandLine: 'devin acp --model test', WorkingSetSize: 40, PrivatePageCount: 20, KernelModeTime: 0, UserModeTime: 0 },
  { ProcessId: 15, ParentProcessId: 14, Name: 'devin.exe', CommandLine: 'devin child', WorkingSetSize: 50, PrivatePageCount: 25, KernelModeTime: 0, UserModeTime: 0 },
  { ProcessId: 16, ParentProcessId: 13, Name: 'CCS Permit Worker.exe', CommandLine: 'CCS Permit Worker.exe scripts/permitting-forever-runner.mjs', WorkingSetSize: 5, PrivatePageCount: 2, KernelModeTime: 0, UserModeTime: 0 },
  { ProcessId: 17, ParentProcessId: 12, Name: 'CCS Permit Worker.exe', CommandLine: 'CCS Permit Worker.exe scripts/permitting-scheduler.mjs', WorkingSetSize: 5, PrivatePageCount: 2, KernelModeTime: 0, UserModeTime: 0 },
  { ProcessId: 18, ParentProcessId: 12, Name: 'CCS Permit Worker.exe', CommandLine: 'CCS Permit Worker.exe scripts/live-serve.tmp.mjs', WorkingSetSize: 5, PrivatePageCount: 2, KernelModeTime: 0, UserModeTime: 0 },
  { ProcessId: 19, ParentProcessId: 12, Name: 'powershell.exe', CommandLine: 'powershell.exe Get-WmiObject Win32_Process | ConvertTo-Json', WorkingSetSize: 5, PrivatePageCount: 2, KernelModeTime: 0, UserModeTime: 0 },
];
const options = { controllerPid: 12, heartbeats: { 'ai-auditor': { pid: 13, state: 'busy' } }, now: 1000, cpuCount: 4 };
const first = buildProcessSnapshot(records, options);
assert.deepEqual(first.rows.map((row) => row.pid), [10, 11, 12, 13, 14, 16, 17, 18, 19]);
assert.equal(first.rows.find((row) => row.pid === 13).name, 'ai-auditor');
assert.equal(first.rows.find((row) => row.pid === 14).name, 'ai-auditor · ACP session');
assert.equal(first.rows.find((row) => row.pid === 14).working_set_bytes, 90);
assert.equal(first.rows.find((row) => row.pid === 16).name, 'ai-auditor subprocess');
assert.equal(first.rows.find((row) => row.pid === 17).name, 'scheduler');
assert.equal(first.rows.find((row) => row.pid === 18).name, 'Dashboard server');
assert.equal(first.rows.find((row) => row.pid === 19).name, 'Process metrics sampler');
const secondRecords = records.map((row) => ({ ...row, UserModeTime: 10000000 }));
const second = buildProcessSnapshot(secondRecords, { ...options, now: 2000, previousCpu: first.nextCpu });
assert.equal(second.rows.find((row) => row.pid === 12).cpu_percent, 25);
assert.equal(second.totals.process_count, 9);
console.log('PASS process-snapshot');
