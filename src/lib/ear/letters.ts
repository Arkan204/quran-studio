/** The signs that the model writes: nothing, 29 letters, and the gap between two words. */
const LETTERS = 'ءابتثجحخدذرزسشصضطظعغفقكلمنهوي';
export const SIGNS = LETTERS.length + 2;
export const GAP = SIGNS - 1;
export const [ALIF, YA] = [LETTERS.indexOf('ا') + 1, LETTERS.indexOf('ي') + 1];

/** Letters that the model does not tell apart. */
const SAME: Readonly<Record<string, string>> = { أ: 'ا', إ: 'ا', آ: 'ا', ٱ: 'ا', ى: 'ي', ئ: 'ي', ؤ: 'و', ة: 'ه' };

const CODES = new Map([...LETTERS].map((letter, i) => [letter, i + 1]));
for (const [letter, other] of Object.entries(SAME)) CODES.set(letter, CODES.get(other)!);

/** The letters of a word of the Quran, as numbers of the signs. Vowel marks are left out: the model does not write them. */
export function codesOf(word: string): number[] {
  const codes: number[] = [];
  for (const letter of word) {
    const code = CODES.get(letter);
    if (code !== undefined) codes.push(code);
  }
  return codes;
}
