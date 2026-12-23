export const cacheOptions = {
  lineSize: [16, 32, 64, 128],
  sets: [1, 2, 4, 8, 16, 32, 64],
  ways: [1, 2, 4, 8],
};

export function cache({ code, lineSize = 64, sets = 4, ways = 1 }) {
  for (const [key, n] of Object.entries({ lineSize, sets, ways }))
    if (!cacheOptions[key].includes(n)) throw Error("Invalid cache geometry.");
  const addresses = code.trim().split(/[\s,]+/);
  if (
    addresses.length > 128 ||
    addresses.some(
      (a) =>
        !/^(?:0x[\da-f]+|\d+)$/i.test(a) || !Number.isSafeInteger(Number(a)),
    )
  )
    throw Error("Supply 1–128 nonnegative byte addresses up to 2^53−1.");
  const buckets = Array.from({ length: sets }, () => []);
  let hits = 0;
  const accesses = addresses.map((a) => {
    const address = Number(a),
      block = Math.floor(address / lineSize),
      set = block % sets,
      tag = Math.floor(block / sets);
    const bucket = buckets[set],
      index = bucket.indexOf(block),
      hit = index !== -1;
    if (hit) {
      hits++;
      bucket.splice(index, 1);
    }
    const evicted = bucket.length === ways ? bucket.pop() : null;
    bucket.unshift(block);
    return { address, block, set, tag, hit, evicted, lines: [...bucket] };
  });
  return {
    accesses,
    hits,
    misses: accesses.length - hits,
    lineSize,
    sets,
    ways,
  };
}

export function parseThreads(code) {
  const threads = code
    .trim()
    .split(/\r?\n/)
    .map((line) => line.split(",").map((x) => x.trim().replace(/\s+/g, " ")));
  if (
    threads.length < 2 ||
    threads.length > 4 ||
    threads.some((t) => t.length > 16)
  )
    throw Error(
      "Use 2–4 lines with up to 16 comma-separated instructions per thread.",
    );
  for (const t of threads) {
    let loaded = false;
    const held = new Set();
    for (const op of t) {
      if (
        !/^(?:load|store|(?:add|fetch_add) -?\d{1,5}|(?:lock|unlock) [a-zA-Z]\w{0,7})$/.test(
          op,
        )
      )
        throw Error("Unknown instruction: " + op.slice(0, 70));
      const [verb, arg] = op.split(" ");
      if (verb === "load") loaded = true;
      if (["add", "store"].includes(verb) && !loaded)
        throw Error("Use load before add or store in each thread.");
      if (verb === "lock") {
        if (held.has(arg))
          throw Error("This model requires non-recursive locks.");
        held.add(arg);
      }
      if (verb === "unlock" && !held.delete(arg))
        throw Error("Each unlock must follow its matching lock.");
    }
    if (held.size)
      throw Error("Every lock must have a matching unlock in its thread.");
  }
  return threads;
}

// The shared integer uses sequentially consistent atomic operations. A read,
// local addition and write are separate steps, unlike one fetch_add.
export function replay(threads, order = []) {
  const locks = new Map(),
    regs = threads.map(() => null),
    pc = threads.map(() => 0);
  let counter = 0;
  function next(t) {
    const op = threads[t][pc[t]];
    if (!op) return null;
    const [verb, arg] = op.split(" ");
    return { op, blocked: verb === "lock" && locks.has(arg) };
  }
  for (const index of order) {
    const step = next(index);
    if (!step || step.blocked) throw Error("The chosen thread cannot run now.");
    const [verb, arg] = step.op.split(" ");
    switch (verb) {
      case "load":
        regs[index] = counter;
        break;
      case "add":
        regs[index] += Number(arg);
        break;
      case "store":
        counter = regs[index];
        break;
      case "fetch_add":
        counter += Number(arg);
        break;
      case "lock":
        locks.set(arg, index);
        break;
      case "unlock":
        locks.delete(arg);
        break;
    }
    pc[index]++;
  }
  const steps = threads.map((_, i) => next(i));
  const ready = steps.flatMap((s, i) => (s && !s.blocked ? [i] : []));
  return {
    counter,
    regs,
    pc,
    locks: [...locks],
    steps,
    ready,
    done: steps.every((x) => !x),
    deadlock: !ready.length && steps.some(Boolean),
  };
}
export function threads({ code }) {
  const programs = parseThreads(code);
  function finish(roundRobin) {
    const order = [];
    let state = replay(programs);
    while (state.ready.length) {
      const previous = order.at(-1) ?? -1;
      const t =
        (roundRobin ? state.ready.find((i) => i > previous) : undefined) ??
        state.ready[0];
      order.push(t);
      state = replay(programs, order);
    }
    return { order, counter: state.counter, deadlock: state.deadlock };
  }
  return { programs, serial: finish(false), roundRobin: finish(true) };
}
