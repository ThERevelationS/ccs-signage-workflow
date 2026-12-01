export class RestartableWorker {
  constructor(createWorker, { onMessage = () => {}, onWarning = () => {}, restartDelaysMs = [1000, 5000, 30000], healthyAfterMs = 60000 } = {}) {
    this.createWorker = createWorker;
    this.onMessage = onMessage;
    this.onWarning = onWarning;
    this.restartDelaysMs = restartDelaysMs;
    this.healthyAfterMs = healthyAfterMs;
    this.restartAttempt = 0;
    this.worker = null;
    this.restartTimer = null;
    this.healthyTimer = null;
    this.stopped = false;
    this.start();
  }

  start() {
    if (this.stopped) return;
    let worker;
    try {
      worker = this.createWorker();
      this.worker = worker;
      worker.unref?.();
      worker.on('message', this.onMessage);
      worker.on('error', (error) => this.failed(worker, `worker error: ${error.message}`));
      worker.on('exit', (code) => this.exited(worker, code));
      this.healthyTimer = setTimeout(() => {
        if (this.worker === worker) this.restartAttempt = 0;
      }, this.healthyAfterMs);
      this.healthyTimer.unref?.();
    } catch (error) {
      this.failed(null, `worker start failed: ${error.message}`);
    }
  }

  failed(worker, message) {
    if (worker && this.worker !== worker) return;
    this.onWarning(message);
    const failedWorker = this.worker;
    this.worker = null;
    clearTimeout(this.healthyTimer);
    this.healthyTimer = null;
    if (failedWorker) void failedWorker.terminate().finally(() => this.scheduleRestart());
    else this.scheduleRestart();
  }

  exited(worker, code) {
    if (this.worker !== worker) return;
    this.worker = null;
    clearTimeout(this.healthyTimer);
    this.healthyTimer = null;
    this.onWarning(`worker exited with code ${code}`);
    this.scheduleRestart();
  }

  scheduleRestart() {
    if (this.stopped || this.restartTimer) return;
    const index = Math.min(this.restartAttempt, this.restartDelaysMs.length - 1);
    const delay = this.restartDelaysMs[index];
    this.restartAttempt = Math.min(this.restartAttempt + 1, this.restartDelaysMs.length - 1);
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null;
      this.start();
    }, delay);
    this.restartTimer.unref?.();
  }

  async stop() {
    this.stopped = true;
    clearTimeout(this.restartTimer);
    clearTimeout(this.healthyTimer);
    this.restartTimer = null;
    this.healthyTimer = null;
    const worker = this.worker;
    this.worker = null;
    if (worker) await worker.terminate();
  }
}
