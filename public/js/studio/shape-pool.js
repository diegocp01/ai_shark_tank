import { cranium } from './cast-shape.js';

// Two workers let the first faces arrive while the wardrobe is being cut.
// Release them as soon as the initial cast is ready. Browsers that disallow
// module workers run the identical mesh generator on the main thread.
const waiting = [];
let busy = 0;

function serve(worker) {
  const job = waiting.shift();
  if (!job) {
    --busy;
    worker.terminate();
    return;
  }
  const {name, measurements, fit, resolve, reject} = job;
  worker.onmessage = ({data}) => {
    resolve(data);
    serve(worker);
  };
  worker.onerror = event => {
    event.preventDefault();
    worker.terminate();
    --busy;
    reject(event);
    for (const task of waiting.splice(0)) task.reject(event);
  };
  worker.postMessage({name, fit, study: measurements.study ? measurements : null});
}

export function prepareShape(name, measurements, fit) {
  if (typeof Worker === 'undefined') return cranium(measurements,fit);
  return new Promise((resolve, reject) => {
    const worker = busy < 2 ? new Worker(new URL('./shape-worker.js',import.meta.url),{type:'module'}) : null;
    waiting.push({name, measurements, fit, resolve, reject});
    if (worker) {
      ++busy;
      serve(worker);
    }
  }).catch(() => cranium(measurements,fit));
}
