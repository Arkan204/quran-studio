/*
 * The same as writePlanes() in yuv.ts, but many pixels at once, because every frame of a moving picture goes through
 * here. A test checks that both give the same numbers. After a change, make yuv.wasm again (needs clang and lld):
 *
 *   clang --target=wasm32 -O3 -msimd128 -nostdlib -Wl,--no-entry,--strip-all,--export=__heap_base -o yuv.wasm yuv.c
 */

typedef unsigned char byte;

static inline int first(unsigned color) { return color & 255; }
static inline int green(unsigned color) { return color >> 8 & 255; }
static inline int third(unsigned color) { return color >> 16 & 255; }

__attribute__((export_name("convert")))
void convert(const unsigned *restrict pixels, byte *restrict planes, int x, int y, int width, int height, int frameWidth, int frameHeight, int blueFirst) {
  const int y0 = blueFirst ? 4064 : 11966, y2 = blueFirst ? 11966 : 4064;
  const int u0 = blueFirst ? 28784 : -6596, u2 = blueFirst ? -6596 : 28784;
  const int v0 = blueFirst ? -2639 : 28784, v2 = blueFirst ? 28784 : -2639;
  for (int row = 0; row < height; row++) {
    const unsigned *restrict from = pixels + row * width;
    byte *restrict to = planes + (y + row) * frameWidth + x;
    for (int i = 0; i < width; i++) to[i] = (y0 * first(from[i]) + 40254 * green(from[i]) + y2 * third(from[i]) + 1081344) >> 16;
  }
  for (int row = 0; row < height; row += 2) {
    const unsigned *restrict upper = pixels + row * width;
    const unsigned *restrict lower = upper + width;
    byte *restrict u = planes + frameWidth * frameHeight + (y + row) * frameWidth / 4 + x / 2;
    byte *restrict v = u + frameWidth * frameHeight / 4;
    for (int i = 0; i < width / 2; i++) {
      const unsigned a = upper[2 * i], b = upper[2 * i + 1], c = lower[2 * i], d = lower[2 * i + 1];
      const int f = first(a) + first(b) + first(c) + first(d);
      const int g = green(a) + green(b) + green(c) + green(d);
      const int t = third(a) + third(b) + third(c) + third(d);
      u[i] = (u0 * f - 22189 * g + u2 * t + 33685504) >> 18;
      v[i] = (v0 * f - 26145 * g + v2 * t + 33685504) >> 18;
    }
  }
}
