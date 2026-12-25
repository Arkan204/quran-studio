import * as ort from 'onnxruntime-web/wasm';
import { BANDS, featuresOf } from './features.ts';
import type { Ear } from './files.ts';
import { toCosts } from './heard.ts';

/**
 * A small neural network that writes down recited letters: https://huggingface.co/Abdou/quran-asr-tiny (MIT licence). It
 * runs in the browser, so no sound ever leaves the device.
 */
export class Model {
  private readonly session: ort.InferenceSession;

  private constructor(session: ort.InferenceSession) {
    this.session = session;
  }

  static async open({ weights, runtime }: Ear): Promise<Model> {
    // More threads need special headers of the web server.
    ort.env.wasm.numThreads = 1;
    // From an address, and not as bytes, the browser compiles it while it reads. For that it has to know what it is.
    const wasm = URL.createObjectURL(new Blob([runtime], { type: 'application/wasm' }));
    ort.env.wasm.wasmPaths = { wasm };
    try {
      return new Model(await ort.InferenceSession.create(new Uint8Array(await weights.arrayBuffer()), { executionProviders: ['wasm'] }));
    } finally {
      URL.revokeObjectURL(wasm);
    }
  }

  /** The costs of what is heard in a short piece of sound, see Heard. */
  async hear(wave: Float32Array): Promise<Uint8Array> {
    const features = featuresOf(wave);
    const count = features.length / BANDS;
    const answer = await this.session.run({
      x: new ort.Tensor('float32', features, [1, count, BANDS]),
      x_lens: new ort.Tensor('int64', BigInt64Array.of(BigInt(count)), [1])
    });
    const logs = answer['log_probs']!;
    const costs = toCosts(logs.data as Float32Array);
    logs.dispose();
    return costs;
  }
}
