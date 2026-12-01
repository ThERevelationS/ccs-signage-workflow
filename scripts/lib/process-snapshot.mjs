const HOST_NAME = 'ccs permit server host.exe';

function number(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function workerNameFor(pid, workerNames) {
  return workerNames.get(pid);
}

export function buildProcessSnapshot(records, {
  controllerPid,
  heartbeats = {},
  previousCpu = new Map(),
  now = Date.now(),
  cpuCount = 1,
} = {}) {
  const processes = new Map();
  for (const raw of records || []) {
    const pid = number(raw.ProcessId ?? raw.processId ?? raw.pid);
    if (!pid) continue;
    processes.set(pid, {
      pid,
      parentPid: number(raw.ParentProcessId ?? raw.parentProcessId ?? raw.parentPid),
      name: String(raw.Name ?? raw.name ?? ''),
      path: String(raw.ExecutablePath ?? raw.executablePath ?? ''),
      commandLine: String(raw.CommandLine ?? raw.commandLine ?? ''),
      started: String(raw.CreationDate ?? raw.creationDate ?? raw.started ?? ''),
      workingSet: number(raw.WorkingSetSize ?? raw.workingSetSize ?? raw.workingSetBytes),
      privateBytes: number(raw.PrivatePageCount ?? raw.privatePageCount ?? raw.privateBytes),
      cpuTime: number(raw.KernelModeTime ?? raw.kernelModeTime) + number(raw.UserModeTime ?? raw.userModeTime),
    });
  }

  const root = processes.get(number(controllerPid));
  if (!root) return { rows: [], totals: { process_count: 0, working_set_bytes: 0, private_bytes: 0, cpu_percent: 0 }, nextCpu: new Map() };

  const children = new Map();
  for (const process of processes.values()) {
    const siblings = children.get(process.parentPid) || [];
    siblings.push(process.pid);
    children.set(process.parentPid, siblings);
  }
  const descendantIds = new Set([root.pid]);
  const pending = [root.pid];
  while (pending.length) {
    for (const childPid of children.get(pending.pop()) || []) {
      if (descendantIds.has(childPid)) continue;
      descendantIds.add(childPid);
      pending.push(childPid);
    }
  }

  const ancestors = [];
  let parent = processes.get(root.parentPid);
  while (parent) {
    ancestors.push(parent.pid);
    if (parent.name.toLowerCase() === HOST_NAME) break;
    parent = processes.get(parent.parentPid);
  }
  const includedIds = new Set([...ancestors, ...descendantIds]);
  const workerNames = new Map();
  for (const [name, heartbeat] of Object.entries(heartbeats)) {
    if (heartbeat?.pid) workerNames.set(number(heartbeat.pid), name);
  }
  const inheritedWorkerName = (pid) => {
    let current = pid;
    while (current && descendantIds.has(current)) {
      const name = workerNames.get(current);
      if (name) return name;
      current = processes.get(current)?.parentPid || 0;
    }
    return null;
  };

  const cpuDelta = new Map();
  const nextCpu = new Map();
  for (const process of processes.values()) {
    nextCpu.set(process.pid, { cpuTime: process.cpuTime, at: now });
    const prior = previousCpu.get(process.pid);
    const elapsedMs = prior ? now - prior.at : 0;
    const elapsedCpuMs = prior ? Math.max(0, (process.cpuTime - prior.cpuTime) / 10000) : 0;
    cpuDelta.set(process.pid, elapsedMs > 0 ? elapsedCpuMs / elapsedMs / Math.max(1, cpuCount) * 100 : 0);
  }

  const acpSessions = new Map();
  const collapsed = new Set();
  for (const pid of descendantIds) {
    const process = processes.get(pid);
    if (process.name.toLowerCase() !== 'devin.exe' || !/(^|\s)acp(\s|$)/i.test(process.commandLine)) continue;
    const sessionDescendants = new Set([pid]);
    const sessionPending = [pid];
    while (sessionPending.length) {
      for (const childPid of children.get(sessionPending.pop()) || []) {
        if (sessionDescendants.has(childPid)) continue;
        sessionDescendants.add(childPid);
        sessionPending.push(childPid);
      }
    }
    for (const childPid of sessionDescendants) if (childPid !== pid) collapsed.add(childPid);
    let ancestorPid = process.parentPid;
    let workerName = null;
    while (ancestorPid && descendantIds.has(ancestorPid)) {
      workerName = workerNameFor(ancestorPid, workerNames);
      if (workerName) break;
      ancestorPid = processes.get(ancestorPid)?.parentPid || 0;
    }
    acpSessions.set(pid, { descendants: sessionDescendants, workerName });
  }

  const cpuPercent = (pidSet) => [...pidSet].reduce((total, pid) => total + (cpuDelta.get(pid) || 0), 0);
  const rows = [];
  for (const pid of includedIds) {
    if (collapsed.has(pid)) continue;
    const process = processes.get(pid);
    if (!process) continue;
    const heartbeatName = workerNameFor(pid, workerNames);
    const acp = acpSessions.get(pid);
    const ids = acp?.descendants || new Set([pid]);
    const workingSet = [...ids].reduce((total, id) => total + (processes.get(id)?.workingSet || 0), 0);
    const privateBytes = [...ids].reduce((total, id) => total + (processes.get(id)?.privateBytes || 0), 0);
    const parentName = processes.get(process.parentPid)?.name.toLowerCase();
    const inheritedName = inheritedWorkerName(process.parentPid);
    const scriptFile = process.commandLine.match(/scripts[\\/][^"'\s]+\.mjs/i)?.[0].split(/[\\/]/).pop();
    const scriptName = scriptFile?.replace(/^permitting-/i, '').replace(/\.mjs$/i, '');
    const script = scriptName === 'live-serve.tmp'
      ? 'Dashboard server'
      : scriptName?.replace(/[-_]+/g, ' ');
    let name = process.name || `Process ${pid}`;
    let status = 'Running';
    if (process.pid === root.pid) name = 'Permit server controller';
    else if (name.toLowerCase() === HOST_NAME) name = 'CCS Permit Server Host';
    else if (process.name.toLowerCase() === 'cmd.exe' && /permit-server\.mjs/i.test(process.commandLine)) name = 'Controller launcher';
    else if (process.name.toLowerCase() === 'typeperf.exe') name = 'Memory counter stream';
    else if (process.name.toLowerCase() === 'powershell.exe' && /keep-awake\.ps1/i.test(process.commandLine)) name = 'Keep-awake helper';
    else if (process.name.toLowerCase() === 'powershell.exe' && /Get-(?:CimInstance|WmiObject) Win32_Process/i.test(process.commandLine)) name = 'Process metrics sampler';
    else if (heartbeatName) {
      name = heartbeatName;
      status = heartbeats[heartbeatName]?.state || 'Running';
    } else if (acp) {
      name = acp.workerName ? `${acp.workerName} · ACP session` : 'Devin ACP session';
      status = 'Session';
    } else if (inheritedName) {
      name = `${inheritedName} subprocess`;
      status = heartbeats[inheritedName]?.state || 'Running';
    } else if (script) name = script;
    else if (parentName === 'devin.exe') name = 'ACP child process';
    else if (parentName === 'ccs permit worker.exe' || process.path.toLowerCase().endsWith('\\ccs permit worker.exe')) name = 'Worker subprocess';
    rows.push({
      pid,
      parent_pid: process.parentPid,
      name,
      image: process.name,
      cpu_percent: Number(cpuPercent(ids).toFixed(2)),
      working_set_bytes: workingSet,
      private_bytes: privateBytes,
      started: process.started,
      status,
    });
  }
  rows.sort((a, b) => a.pid - b.pid);
  const totals = rows.reduce((sum, row) => ({
    process_count: sum.process_count + 1,
    working_set_bytes: sum.working_set_bytes + row.working_set_bytes,
    private_bytes: sum.private_bytes + row.private_bytes,
    cpu_percent: sum.cpu_percent + row.cpu_percent,
  }), { process_count: 0, working_set_bytes: 0, private_bytes: 0, cpu_percent: 0 });
  return { rows, totals, nextCpu };
}
