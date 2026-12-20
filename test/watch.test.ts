import { test } from "node:test";
import assert from "node:assert/strict";
import { debounce, watchLoop, type Scheduler } from "../src/watch.ts";

interface FakeScheduler extends Scheduler {
  runAll(): void;
  pending(): number;
}

function fakeScheduler(): FakeScheduler {
  let next = 1;
  const timers = new Map<number, () => void>();
  return {
    setTimeout(callback) {
      const id = next++;
      timers.set(id, callback);
      return id;
    },
    clearTimeout(handle) {
      timers.delete(handle as number);
    },
    runAll() {
      for (const [id, callback] of [...timers]) {
        timers.delete(id);
        callback();
      }
    },
    pending() {
      return timers.size;
    },
  };
}

test("debounce collapses a burst into one call", () => {
  const scheduler = fakeScheduler();
  let calls = 0;
  const debounced = debounce(() => {
    calls++;
  }, 100, scheduler);
  debounced.call();
  debounced.call();
  debounced.call();
  assert.equal(calls, 0);
  assert.equal(scheduler.pending(), 1);
  scheduler.runAll();
  assert.equal(calls, 1);
});

test("debounce cancel drops the pending call", () => {
  const scheduler = fakeScheduler();
  let calls = 0;
  const debounced = debounce(() => {
    calls++;
  }, 100, scheduler);
  debounced.call();
  debounced.cancel();
  scheduler.runAll();
  assert.equal(calls, 0);
});

test("watchLoop rebuilds on change and resolves on interrupt", async () => {
  const scheduler = fakeScheduler();
  let onChange: (() => void) | null = null;
  let interrupt: (() => void) | null = null;
  let closed = false;
  let rebuilds = 0;
  const logs: string[] = [];

  const loop = watchLoop(
    "deck.md",
    () => {
      rebuilds++;
    },
    {
      watchFile: (_path, callback) => {
        onChange = callback;
        return () => {
          closed = true;
        };
      },
      onInterrupt: (handler) => {
        interrupt = handler;
      },
      scheduler,
    },
    { info: (line) => logs.push(line), error: (line) => logs.push(`error: ${line}`) },
  );

  assert.ok(onChange !== null);
  (onChange as unknown as () => void)();
  scheduler.runAll();
  assert.equal(rebuilds, 1);
  assert.match(logs[0] ?? "", /watching deck\.md/);

  (interrupt as unknown as () => void)();
  await loop;
  assert.equal(closed, true);
});

test("watchLoop keeps watching when a rebuild fails", async () => {
  const scheduler = fakeScheduler();
  let onChange: (() => void) | null = null;
  let interrupt: (() => void) | null = null;
  const errors: string[] = [];
  let attempts = 0;

  const loop = watchLoop(
    "deck.md",
    () => {
      attempts++;
      if (attempts === 1) throw new Error("deck is empty: deck.md");
    },
    {
      watchFile: (_path, callback) => {
        onChange = callback;
        return () => {};
      },
      onInterrupt: (handler) => {
        interrupt = handler;
      },
      scheduler,
    },
    { info: () => {}, error: (line) => errors.push(line) },
  );

  (onChange as unknown as () => void)();
  scheduler.runAll();
  assert.deepEqual(errors, ["deck is empty: deck.md"]);

  (onChange as unknown as () => void)();
  scheduler.runAll();
  assert.equal(attempts, 2);

  (interrupt as unknown as () => void)();
  await loop;
});
