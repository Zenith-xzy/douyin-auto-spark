const { spawnSync } = require('node:child_process');
const fs = require('node:fs');

function beijingDate(ms) {
  return new Date(ms + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function retryDelay(start, now) {
  const day = beijingDate(start);
  const deadline = Date.parse(`${day}T11:00:00+08:00`);
  if (beijingDate(now) !== day || now >= deadline) return null;
  return Math.max(0, deadline - now);
}

function hasRetryHistory() {
  try {
    const config = JSON.parse(fs.readFileSync('config.json', 'utf8'));
    const history = JSON.parse(fs.readFileSync('artifacts/history.json', 'utf8'));
    return config.prevent_duplicates === true && history !== null &&
      typeof history === 'object' && !Array.isArray(history) && Object.keys(history).length > 0;
  } catch {
    return false;
  }
}

function hasUncertainHistory() {
  try {
    const history = JSON.parse(fs.readFileSync('artifacts/history.json', 'utf8'));
    return Object.values(history).some(entry => entry.status === 'unknown');
  } catch {
    return false;
  }
}

async function runScheduled({ now = Date.now, run, canRetry = hasRetryHistory,
  sleep = ms => new Promise(resolve => setTimeout(resolve, ms)) }) {
  const start = now();
  const code = run();
  if (code !== 1) return code;
  if (!canRetry()) {
    console.log('缺少可用发送历史，跳过重试。');
    return code;
  }
  const delay = retryDelay(start, now());
  if (delay === null) {
    console.log('已过重试时间，跳过重试。');
    return code;
  }
  console.log('等待北京时间 11 点重试一次。');
  await sleep(delay);
  if (beijingDate(now()) !== beijingDate(start)) return code;
  return run();
}

if (require.main === module) {
  const run = () => {
    const result = spawnSync('python', ['run.py'], { stdio: 'inherit' });
    if (result.error) console.error(result.error.message);
    return result.status ?? 2;
  };
  runScheduled({ run }).then(code => {
    if (code === 0 && hasUncertainHistory()) {
      console.error('存在结果未确认的发送，需人工核对。');
      code = 1;
    }
    process.exitCode = code;
  }).catch(error => {
    console.error(error.message);
    process.exitCode = 2;
  });
}

module.exports = { beijingDate, retryDelay, runScheduled, hasRetryHistory };
