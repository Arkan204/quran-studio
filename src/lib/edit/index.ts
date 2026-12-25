/** Splitting, joining and timing of clips. Pure functions: a change returns a new list, or the same one when nothing changed. */
export { approve, canSplit, dropShifts, goesOn, joinNext, moveEdge, passOn, setShift, setSize, setText, showings, splitAt, splitClip } from './change.ts';
export { cured, cureOf, type Cure } from './cure.ts';
export { keepTimes, makeClips, retime } from './make.ts';
export { arabicOf, clipAt, isRushed, labelOf, lettersIn, numbersOf, repeatsIn, splitPoints } from './read.ts';
