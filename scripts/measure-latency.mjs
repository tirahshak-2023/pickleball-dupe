import { performance } from 'node:perf_hooks';
import { ONLINE_SIMULATION_VERSION } from '../src/constants.js';

const SAMPLE_COUNT = 30;
const OPEN_TIMEOUT_MS = 120_000;
const MESSAGE_TIMEOUT_MS = 10_000;

function endpointFrom(input) {
  const endpoint = new URL(input);
  if (endpoint.protocol === 'https:') endpoint.protocol = 'wss:';
  else if (endpoint.protocol === 'http:') endpoint.protocol = 'ws:';
  if (!['ws:', 'wss:'].includes(endpoint.protocol)) {
    throw new Error(`Unsupported URL protocol: ${endpoint.protocol}`);
  }
  endpoint.pathname = '/match';
  endpoint.search = '';
  endpoint.hash = '';
  return endpoint;
}

function createPeer(endpoint) {
  const socket = new WebSocket(endpoint);
  const messages = [];
  const waiters = [];
  const peer = {
    socket,
    lastTick: 0,
    open: new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', () => reject(new Error(`Unable to connect to ${endpoint.origin}`)), { once: true });
    }),
    send(message) {
      socket.send(JSON.stringify(message));
    },
    waitFor(predicate, timeoutMs = MESSAGE_TIMEOUT_MS) {
      const index = messages.findIndex(predicate);
      if (index >= 0) return Promise.resolve(messages.splice(index, 1)[0]);
      return new Promise((resolve, reject) => {
        const waiter = {
          predicate,
          resolve,
          reject,
          timer: setTimeout(() => {
            const waiterIndex = waiters.indexOf(waiter);
            if (waiterIndex >= 0) waiters.splice(waiterIndex, 1);
            reject(new Error(`Timed out waiting for a response from ${endpoint.origin}`));
          }, timeoutMs),
        };
        waiters.push(waiter);
      });
    },
  };

  socket.addEventListener('message', (event) => {
    const message = JSON.parse(String(event.data));
    if (message.type === 'tick') peer.lastTick = message.tick;
    for (let index = waiters.length - 1; index >= 0; index--) {
      if (waiters[index].predicate(message)) {
        const [waiter] = waiters.splice(index, 1);
        clearTimeout(waiter.timer);
        waiter.resolve(message);
      }
    }
    if (messages.length >= 256) messages.shift();
    messages.push(message);
  });

  return peer;
}

function withTimeout(promise, timeoutMs, message) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), timeoutMs);
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (error) => { clearTimeout(timer); reject(error); },
    );
  });
}

function percentile(sorted, fraction) {
  return sorted[Math.ceil(sorted.length * fraction) - 1];
}

async function measure(input) {
  const endpoint = endpointFrom(input);
  const peers = [createPeer(endpoint), createPeer(endpoint)];
  try {
    await Promise.all(peers.map((peer) =>
      withTimeout(peer.open, OPEN_TIMEOUT_MS, `Timed out connecting to ${endpoint.origin}`)));
    peers.forEach((peer) => peer.send({ type: 'join', simulationVersion: ONLINE_SIMULATION_VERSION }));
    const matched = await Promise.all(peers.map((peer) => peer.waitFor((message) => message.type === 'matched', OPEN_TIMEOUT_MS)));
    const side = matched[0].side;
    const peer = peers[0];
    const aim = { x: 0, z: side === 'near' ? -5.2 : 5.2 };
    const samples = [];

    for (let index = 0; index < SAMPLE_COUNT; index++) {
      const target = index % 2 === 0 ? 0.25 : -0.25;
      const afterTick = peer.lastTick;
      const startedAt = performance.now();
      peer.send({
        type: 'state',
        side,
        move: { x: target, z: 0 },
        aim,
      });
      await peer.waitFor((message) =>
        message.type === 'tick' &&
        message.tick > afterTick &&
        message.states?.[side]?.move?.x === target);
      samples.push(performance.now() - startedAt);
    }

    samples.sort((a, b) => a - b);
    const median = (samples[14] + samples[15]) / 2;
    console.log(`${endpoint.origin}: ${samples.length} samples · median ${median.toFixed(1)} ms · p95 ${percentile(samples, 0.95).toFixed(1)} ms`);
  } finally {
    for (const peer of peers) {
      if (peer.socket.readyState === WebSocket.OPEN) {
        peer.send({ type: 'leave' });
        peer.socket.close();
      }
    }
  }
}

const urls = process.argv.slice(2);
if (urls.length === 0) {
  console.error('Usage: node scripts/measure-latency.mjs <service-url> [<service-url> ...]');
  process.exitCode = 1;
} else {
  for (const url of urls) await measure(url);
}
