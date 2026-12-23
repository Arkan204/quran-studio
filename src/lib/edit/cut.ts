import type { Span, SurahText } from '../types.ts';
import { verseWords } from './arabic.ts';
import { cutText, idOf, marked, meaningOf, type Part } from './part.ts';
import { stopsIn } from './read.ts';
import { textsOf } from './texts.ts';

/** Cuts a part before word `at`, counted from its first word. The Kurdish text is cut to match, or as the person has cut it: `own`. */
export function cutPart(part: Part, at: number, text: SurahText, own?: readonly [string, string]): [Part, Part] {
  const [before, after] = cutSpans(part.spans, at);
  const { texts, sure } = own ? { texts: own, sure: [true] } : (ownTexts(part, before, after, text) ?? cutText(part.text, textsOf(part, text), stopsIn(part, text), [at]));
  const check = marked(part.check, 'text', !own && (part.check.includes('text') || !sure[0]));
  return [
    { ...part, spans: before, text: texts[0] ?? '', check },
    { ...part, id: idOf(after[0]!), spans: after, text: texts[1] ?? '', check }
  ];
}

function cutSpans(spans: readonly Span[], at: number): [Span[], Span[]] {
  let before = 0;
  const [left, right]: [Span[], Span[]] = [[], []];
  for (const span of spans) {
    const cut = Math.min(span.to, Math.max(span.from, span.from + at - before));
    if (cut > span.from) left.push({ ...span, to: cut });
    if (cut < span.to) right.push({ ...span, from: cut });
    before += span.to - span.from;
  }
  return [left, right];
}

/** Between two verses the cut is certain when one side still has the untouched words of its own meaning. New lines in it are no change. */
function ownTexts(part: Part, before: readonly Span[], after: readonly Span[], text: SurahText): { texts: string[]; sure: boolean[] } | null {
  if (after[0]!.from > 0) return null;
  const words = [...part.text.matchAll(/\S+/g)];
  const meaning = (spans: readonly Span[]): string[] =>
    spans.every((span) => isWhole(span, text)) ? spans.flatMap(({ ayah }) => meaningOf(ayah, text).split(/\s+/).filter(Boolean)) : [];
  const stands = (own: readonly string[], from: number): boolean => own.length > 0 && own.every((word, i) => words[from + i]?.[0] === word);
  const [left, right] = [meaning(before), meaning(after)];
  const last = words.length - right.length;
  if (!stands(left, 0) && !stands(right, last)) return null;
  const cut = words[stands(left, 0) ? left.length : last]?.index ?? part.text.length;
  return { texts: [part.text.slice(0, cut).trim(), part.text.slice(cut).trim()], sure: [true] };
}

export const isWhole = ({ ayah, from, to }: Span, text: SurahText): boolean => from === 0 && to === verseWords(ayah, text).length;
