import { BufferTarget, Mp4OutputFormat, StreamTarget, type StreamTargetChunk, type Target } from 'mediabunny';
import { openFolder } from './disk.ts';
import { ExportError, orFail } from './error.ts';

/** Bytes that may stay in memory. Everything larger is written to the disk. */
const IN_MEMORY = 64e6;

/** Bytes that are gathered before the disk is asked to write. */
const CHUNK = 2 ** 22;

/** The finished video while it is being written. Its index is in front, so it plays before all of it is there. */
export interface VideoFile {
  format: Mp4OutputFormat;
  target: Target;
  finish(): Promise<Blob>;
}

/** Only workers can write a private file step by step; the types of the window do not know it. */
interface Disk {
  write(data: BufferSource, options: { at: number }): number;
  truncate(size: number): void | Promise<void>;
  flush(): void | Promise<void>;
  close(): void | Promise<void>;
}

/** `size` is a guess of the number of bytes. */
export async function openVideoFile(size: number): Promise<VideoFile> {
  return (size > IN_MEMORY && (await onDisk(size))) || inMemory();
}

function inMemory(): VideoFile {
  const target = new BufferTarget();
  return {
    format: new Mp4OutputFormat({ fastStart: 'in-memory' }),
    target,
    finish: async () => new Blob([target.buffer ?? new ArrayBuffer(0)], { type: 'video/mp4' })
  };
}

async function onDisk(size: number): Promise<VideoFile | null> {
  const folder = await openFolder();
  if (!folder) return null;
  const file = await folder.getFileHandle(`${Date.now()}.mp4`, { create: true });
  const disk = await (file as FileSystemFileHandle & { createSyncAccessHandle(): Promise<Disk> }).createSyncAccessHandle();
  // Taking the room now shows at once when there is not enough. What the browser says about the free space is not exact.
  await orFail('no-space', async () => disk.truncate(size));

  let end = 0;
  const writable = new WritableStream<StreamTargetChunk>({
    write: ({ data, position }) => {
      if (disk.write(data, { at: position }) < data.byteLength) throw new ExportError('no-space');
      end = Math.max(end, position + data.byteLength);
    }
  });
  return {
    // The room for the index is kept free at the start, because nothing that is written can be moved later.
    format: new Mp4OutputFormat({ fastStart: 'reserve' }),
    target: new StreamTarget(writable, { chunked: true, chunkSize: CHUNK }),
    finish: async () => {
      await disk.truncate(end);
      await disk.flush();
      await disk.close();
      const video = await file.getFile();
      return video.slice(0, video.size, 'video/mp4');
    }
  };
}
