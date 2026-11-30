// Web Worker entry: runs one dot job (see dotJobs.ts) off the main thread
// and posts the result back (its buffers transferred, not copied).

import { dotJobTransfer, runDotJob, type DotJob } from "./dotJobs";

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<DotJob>) => void) | null;
  postMessage: (message: unknown, transfer: Transferable[]) => void;
};

scope.onmessage = (event) => {
  try {
    const started = performance.now();
    const result = runDotJob(event.data);
    // `ms`: how long the job itself took, for the Performance panel.
    scope.postMessage(
      { result, ms: performance.now() - started },
      dotJobTransfer(result),
    );
  } catch (error) {
    scope.postMessage({ error: String(error) }, []);
  }
};
