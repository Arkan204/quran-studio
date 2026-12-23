import wasm from './yuv.wasm?url';
import { planesSize, writePlanes, type Area } from './yuv.ts';

/** Turns the pixels of a frame into the colours of the video. */
export interface Converter {
  /** Room for the pixels of a whole frame. An area lies at its start, row by row. */
  pixels: Uint8Array<ArrayBuffer>;
  /** The frame in the colours of the video. */
  planes: Uint8Array<ArrayBuffer>;
  /** Takes over the area that was put into `pixels`. `blueFirst`: the colours are blue, green, red. */
  convert(area: Area, blueFirst: boolean): void;
}

/** What yuv.c offers. Places in its memory are numbers. */
interface Module {
  memory: WebAssembly.Memory;
  __heap_base: WebAssembly.Global<'i32'>;
  convert(pixels: number, planes: number, x: number, y: number, width: number, height: number, frameWidth: number, frameHeight: number, blueFirst: number): void;
}

const PAGE = 65_536;

/** With WebAssembly this is about four times as quick. Without it, or without its file, the result is the same. */
export async function openConverter(width: number, height: number, read: () => Promise<ArrayBuffer> = readFile): Promise<Converter> {
  try {
    const { instance } = await WebAssembly.instantiate(await read());
    return quick(instance.exports as unknown as Module, width, height);
  } catch {
    return plain(width, height);
  }
}

async function readFile(): Promise<ArrayBuffer> {
  const answer = await fetch(wasm);
  if (!answer.ok) throw new Error(`${answer.status} for ${wasm}`);
  return answer.arrayBuffer();
}

function quick({ memory, __heap_base, convert }: Module, width: number, height: number): Converter {
  const pixels = Math.ceil(__heap_base.value / 16) * 16;
  const planes = pixels + width * height * 4;
  memory.grow(Math.ceil((planes + planesSize(width, height) - memory.buffer.byteLength) / PAGE));
  return {
    pixels: new Uint8Array(memory.buffer, pixels, width * height * 4),
    planes: new Uint8Array(memory.buffer, planes, planesSize(width, height)),
    convert: (area, blueFirst) => convert(pixels, planes, area.x, area.y, area.width, area.height, width, height, Number(blueFirst))
  };
}

function plain(width: number, height: number): Converter {
  const pixels = new Uint8Array(width * height * 4);
  const planes = new Uint8Array(planesSize(width, height));
  return { pixels, planes, convert: (area, blueFirst) => writePlanes({ data: pixels, blueFirst }, area, planes, width, height) };
}
