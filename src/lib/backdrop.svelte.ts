import { getBlob, putBlob } from './store';
import type { Background } from './types';

/** A photo from a phone can have 50 million pixels; the largest video needs 3840 on its long side. */
const LARGEST = 3840;
/** The long side of the copy that is kept for lists and tiles. */
const SMALL = 480;
/** Milliseconds to wait for another moment of a film. */
const PATIENCE = 2000;

async function picture(blob: Blob): Promise<ImageBitmap> {
  const whole = await createImageBitmap(blob);
  const long = Math.max(whole.width, whole.height);
  if (long <= LARGEST) return whole;
  const small = await createImageBitmap(whole, { resizeWidth: Math.round((whole.width * LARGEST) / long), resizeHeight: Math.round((whole.height * LARGEST) / long), resizeQuality: 'high' });
  whole.close();
  return small;
}

/** codec: the browser cannot read this kind of video. broken: it is no picture or video at all, or it is damaged. */
export class BackError extends Error {
  override readonly name = 'BackError';

  constructor(
    readonly code: 'codec' | 'broken',
    options?: ErrorOptions
  ) {
    super(`Background: ${code}`, options);
  }
}

async function openVideo(url: string): Promise<HTMLVideoElement> {
  const video = document.createElement('video');
  Object.assign(video, { muted: true, loop: true, playsInline: true, preload: 'auto' });
  await new Promise((done, fail) => {
    video.onloadeddata = done;
    video.onerror = () => fail(new BackError('codec', { cause: video.error }));
    video.src = url;
  });
  // When only the picture cannot be read, the browser plays the sound and shows nothing, without any error.
  if (!video.videoWidth) throw new BackError('codec');
  return video;
}

/** The small copy is kept beside the file, so a list of videos does not have to open all the large files. */
const smallOf = (blob: string): string => `${blob}.small`;

/** A small copy in a format in which one can still see through a picture. Safari makes a PNG of it, which can do that too. */
const COPY = { type: 'image/webp', quality: 0.85 };

function shrink(source: CanvasImageSource, width: number, height: number): Promise<Blob> {
  const scale = Math.min(1, SMALL / Math.max(width, height));
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
  canvas.getContext('2d')!.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas.convertToBlob(COPY);
}

/** Opens the file once to see whether this browser can show it. */
async function look(file: File): Promise<{ kind: Background['kind']; small: Blob }> {
  if (!file.type.startsWith('video/')) {
    const image = await createImageBitmap(file).catch((cause: unknown) => {
      throw new BackError('broken', { cause });
    });
    const small = await shrink(image, image.width, image.height);
    image.close();
    return { kind: 'image', small };
  }
  const url = URL.createObjectURL(file);
  try {
    const video = await openVideo(url);
    const small = await shrink(video, video.videoWidth, video.videoHeight);
    video.removeAttribute('src');
    return { kind: 'video', small };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Keeps the person's own picture or video on this device, to be the background of a video. */
export async function keepBack(file: File): Promise<Background> {
  const { kind, small } = await look(file);
  const blob = `back-${crypto.randomUUID()}`;
  await putBlob(blob, file);
  await putBlob(smallOf(blob), small);
  return { kind, blob, dim: 0.45 };
}

/** The small copy, ready to be drawn. Null when there is none. */
export async function smallPicture({ blob }: Background): Promise<ImageBitmap | null> {
  const small = await getBlob(smallOf(blob)).catch(() => undefined);
  return small ? createImageBitmap(small) : null;
}

/** The person's own picture or video behind the text, ready to be drawn in the preview. */
export class Backdrop {
  source = $state.raw<CanvasImageSource | null>(null);
  /** Counts the pictures of a video, because the video element itself never changes. */
  beat = $state(0);
  broken = $state(false);

  #key = '';
  #url = '';
  #video: HTMLVideoElement | null = null;

  async show(back: Background | null): Promise<void> {
    const key = back?.blob ?? '';
    if (key === this.#key) return;
    this.clear();
    this.#key = key;
    if (!back) return;
    void this.#showSmall(back);
    try {
      const blob = await getBlob(back.blob);
      if (!blob) throw new Error('The background is not on this device any more.');
      const source = back.kind === 'image' ? await picture(blob) : await this.#open(blob);
      if (key === this.#key) this.#paint(source);
    } catch {
      if (key !== this.#key) return;
      this.#paint(null);
      this.broken = true;
    }
  }

  /** A large film takes a moment. Until it is there, its small copy stands for it. */
  async #showSmall(back: Background): Promise<void> {
    const small = await smallPicture(back).catch(() => null);
    if (back.blob === this.#key && !this.source && !this.broken) this.#paint(small);
    else small?.close();
  }

  #paint(source: CanvasImageSource | null): void {
    if (this.source instanceof ImageBitmap) this.source.close();
    this.source = source;
  }

  /** A video follows the sound; it starts again when it is shorter. */
  follow(time: number, playing: boolean, rate: number): void {
    const video = this.#video;
    // Reading `source` makes the caller follow again as soon as the video is there.
    if (!this.source || !video || !video.duration) return;
    const at = time % video.duration;
    if (!playing) {
      video.pause();
      if (Math.abs(video.currentTime - at) > 0.02) video.currentTime = at;
      return;
    }
    video.playbackRate = rate;
    const drift = Math.abs(video.currentTime - at);
    if (Math.min(drift, video.duration - drift) > 0.2) video.currentTime = at;
    if (video.paused) void video.play().catch(() => {});
  }

  /** Brings a film to this second of the video, and waits for its picture. */
  async goTo(time: number): Promise<void> {
    const video = this.#video;
    if (!video?.duration) return;
    video.pause();
    await new Promise((done) => {
      video.addEventListener('seeked', done, { once: true });
      setTimeout(done, PATIENCE);
      video.currentTime = time % video.duration;
    });
  }

  clear(): void {
    this.#video?.pause();
    this.#video?.removeAttribute('src');
    this.#video = null;
    this.#paint(null);
    this.broken = false;
    this.#key = '';
    URL.revokeObjectURL(this.#url);
    this.#url = '';
  }

  async #open(blob: Blob): Promise<HTMLVideoElement> {
    const url = (this.#url = URL.createObjectURL(blob));
    const video = await openVideo(url);
    if (url !== this.#url) return video; // another background was chosen meanwhile
    this.#video = video;
    const paint = (): void => {
      if (this.#video !== video) return;
      this.beat++;
      video.requestVideoFrameCallback(paint);
    };
    video.requestVideoFrameCallback(paint);
    return video;
  }
}
