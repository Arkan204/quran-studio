/** One letter for all that people type for each other on Arabic, Persian and Kurdish keyboards. */
const SAME: Record<string, string> = {
  ي: 'ی', ى: 'ی', ێ: 'ی', ې: 'ی', ك: 'ک', ة: 'ه', ە: 'ه', ھ: 'ه', ہ: 'ه', ٱ: 'ا', ۆ: 'و', ۇ: 'و', ڕ: 'ر', ڵ: 'ل', ڤ: 'ف'
};

function plainLetter(letter: string): string {
  if (letter === 'ئ') return letter; // a letter of its own in Kurdish, not a ی with a sign
  const bare = letter.normalize('NFKD').replace(/[\p{M}\p{Cf}\p{Lm}ء'’‘]/gu, '').toLowerCase();
  if (/^[٠-٩۰-۹]$/.test(bare)) return String(bare.charCodeAt(0) & 15);
  return SAME[bare] ?? (/^[\p{L}\p{N}]*$/u.test(bare) ? bare : ' ');
}

const plainLetters: string[] = []; // by character code, filled when a character turns up

/**
 * Plain letters for searching: no vowel signs, one form of every letter, no doubled و and ی (بوو and بو), Latin digits, no
 * punctuation. "ﷺ" goes first: taken apart it would put the name of God into every verse that mentions the prophet.
 */
export function fold(text: string): string {
  const composed = text.replace(/ﷺ/g, ' ').normalize('NFKC');
  let folded = '';
  let last = ' ';
  for (let i = 0; i < composed.length; i++) {
    const next = (plainLetters[composed.charCodeAt(i)] ??= plainLetter(composed.charAt(i)));
    if (next === '' || (next === last && ' وی'.includes(next))) continue;
    folded += next;
    last = next;
  }
  return folded.trimEnd();
}
