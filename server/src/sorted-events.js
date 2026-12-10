import { createReadStream } from 'node:fs';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import path from 'node:path';
import os from 'node:os';

// External merge sort keeps full event-history calculations without holding the
// entire history in the Node heap. The sequence number preserves stable ties.
export async function* sortedEvents(source, project, compare, { chunkSize = 10000, tempRoot = os.tmpdir() } = {}) {
  const order = (a, b) => compare(a.value, b.value) || a.sequence - b.sequence;
  let directory, chunk = [], sequence = 0;
  const files = [], readers = [], streams = [];
  const spill = async () => {
    if (!directory) {
      await mkdir(tempRoot, { recursive: true });
      directory = await mkdtemp(path.join(tempRoot, 'productivity-sort-'));
    }
    chunk.sort(order);
    const file = path.join(directory, `${files.length}.jsonl`);
    await writeFile(file, chunk.map(item => JSON.stringify(item)).join('\n') + '\n');
    files.push(file);
    chunk = [];
  };
  try {
    for await (const row of source) {
      const value = project(row);
      if (!value) continue;
      chunk.push({ value, sequence: sequence++ });
      if (chunk.length >= chunkSize) await spill();
    }
    if (!files.length) {
      chunk.sort(order);
      for (const item of chunk) yield item.value;
      return;
    }
    if (chunk.length) await spill();
    const heap = [];
    const push = item => {
      let i = heap.length;
      heap.push(item);
      while (i > 0) {
        const parent = (i - 1) >> 1;
        if (order(heap[parent], item) <= 0) break;
        heap[i] = heap[parent];
        i = parent;
      }
      heap[i] = item;
    };
    const pop = () => {
      const first = heap[0], tail = heap.pop();
      if (heap.length) {
        let i = 0;
        while (i * 2 + 1 < heap.length) {
          let child = i * 2 + 1;
          if (child + 1 < heap.length && order(heap[child + 1], heap[child]) < 0) child++;
          if (order(tail, heap[child]) <= 0) break;
          heap[i] = heap[child];
          i = child;
        }
        heap[i] = tail;
      }
      return first;
    };
    for (let index = 0; index < files.length; index++) {
      const stream = createReadStream(files[index]);
      streams.push(stream);
      const reader = createInterface({ input: stream, crlfDelay: Infinity });
      readers.push(reader);
      const iterator = reader[Symbol.asyncIterator]();
      const first = await iterator.next();
      if (!first.done) push({ ...JSON.parse(first.value), iterator });
    }
    while (heap.length) {
      const item = pop();
      yield item.value;
      const next = await item.iterator.next();
      if (!next.done) push({ ...JSON.parse(next.value), iterator: item.iterator });
    }
  } finally {
    for (const reader of readers) reader.close();
    for (const stream of streams) stream.destroy();
    if (directory) await rm(directory, { recursive: true, force: true });
  }
}

// Apply the existing tie-breaker to each whole timestamp group, even if a group
// crosses a spill boundary. This retains the original event ordering rules.
export async function* chronologicalEvents(source, project, compare, options) {
  let group = [], time;
  for await (const event of sortedEvents(source, project, (a, b) => a._time.ms - b._time.ms, options)) {
    if (group.length && event._time.ms !== time) {
      group.sort(compare);
      yield* group;
      group = [];
    }
    time = event._time.ms;
    group.push(event);
  }
  group.sort(compare);
  yield* group;
}
