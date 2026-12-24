import { ensure, type Snapshot } from "./model";
export async function readAmr(
  file: File,
  signal: AbortSignal,
): Promise<Snapshot> {
  ensure(
    /\.amr$/i.test(file.name) &&
      file.size >= 4096 &&
      file.size <= 100 * 1024 * 1024,
  );
  const [{ default: source }, buf] = await Promise.all([
    import("virtual:alameer-reader"),
    file.arrayBuffer(),
  ]);
  signal.throwIfAborted();
  const url = URL.createObjectURL(
    new Blob([source], { type: "text/javascript" }),
  );
  try {
    const worker = new Worker(url);
    return await new Promise<Snapshot>((resolve, reject) => {
      const stop = () => {
        clearTimeout(timer);
        worker.terminate();
        signal.removeEventListener("abort", fail);
      };
      const fail = () => {
        stop();
        reject(Error("Invalid AMR"));
      };
      const timer = setTimeout(fail, 45000);
      worker.onmessage = (e) => {
        stop();
        if (e.data) resolve(e.data);
        else reject(Error("Invalid AMR"));
      };
      worker.onerror = fail;
      signal.addEventListener("abort", fail, { once: true });
      worker.postMessage(buf, [buf]);
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}
