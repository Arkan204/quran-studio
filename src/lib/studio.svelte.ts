import { loadSurahs, loadText } from './data';
import { approve, canSplit, clipAt, cured, cureOf, dropShifts, goesOn, isRushed, joinNext, moveEdge, passOn, retime, setShift, setSize, setText, splitAt, splitClip } from './edit';
import { doubt, loadVoice, soundOf, type Step } from './make';
import { faceOf } from './fonts.svelte';
import { namesOf } from './names';
import { keepPeaks, peaksOf } from './peaks';
import { loadPrefs, savePrefs } from './prefs';
import { styleOf } from './render/frame';
import { isUsual } from './render/place';
import { fadeOut } from './sound/fade';
import { letGo } from './sound/net';
import { quietest } from './sound/pauses';
import { Player } from './sound/player';
import { getBlob, getProject, putBlob, saveProject } from './store';
import { listen, tell } from './tabs';
import type { Background, Clip, Peaks, Project, Reciter, Shifts, Sizes, Surah, SurahText } from './types';

/** With these, the next video begins as this one. */
const STYLE = ['look', 'format', 'arabic', 'tafsir', 'shift', 'showTafsir', 'showNumbers', 'names', 'font', 'back'] as const;
const SAVE_AFTER = 500;
/** Seconds after which moving markers are put exactly on the sound again. */
const STRETCH = 4;
const TRY_AGAIN = 5000;
const TYPING_PAUSE = 1200;
const HISTORY = 200;

export class OpenError extends Error {}

/** One open video: its content, the playback, undo and saving. Every change replaces `project`, so undo is a list of old values. */
export class Studio {
  project = $state.raw() as Project;
  sound = $state.raw() as Blob;
  peaks = $state.raw() as Peaks;
  time = $state(0);
  playing = $state(false);
  rate = $state(1);
  selected = $state('');
  saved = $state<'yes' | 'soon' | 'no'>('yes');
  /** Why the last changes could not be saved. */
  notSaved = $state.raw<unknown>(null);
  /** A new voice on its way. It takes the place of the old one when it is here. */
  coming = $state.raw<{ voice: Reciter | File; step: Step } | null>(null);
  /** Why the last new voice did not arrive. */
  missed = $state.raw<unknown>(null);
  /** True when the video was deleted in another tab. */
  gone = $state(false);
  /** True while the finished video is being made. */
  exporting = $state(false);
  /** The person's own background when another look is being tried, so it can come back with one click. */
  kept = $state.raw<Background | null>(null);
  /** Clips that were just split or joined. The timeline lights them up for a moment. */
  fresh = $state.raw<ReadonlySet<string>>(new Set());

  /** Changes whenever a marker that moves by itself has to start again: after a jump, and every few seconds. */
  readonly anchor = $derived.by(() => `${this.#jumps} ${Math.floor(this.time / STRETCH)}`);
  /** How often the person jumped to another moment or pressed play. */
  get jumps(): number {
    return this.#jumps;
  }

  /** How every picture of this video is drawn. */
  readonly style = $derived.by(() => styleOf(this.project, faceOf(this.project.font), namesOf(this.project, this.surah)));
  readonly clips = $derived(this.project.clips);
  readonly index = $derived(Math.max(0, this.clips.findIndex((clip) => clip.id === this.selected)));
  readonly clip = $derived(this.clips[this.index] as Clip);
  readonly canSplit = $derived(canSplit(this.clip));
  /** True when the text goes on in the next clip, so the two can be joined. */
  readonly canJoin = $derived.by(() => goesOn(this.clips, this.index, this.text));
  /** True when the next clip continues the same verse. */
  readonly goesOn = $derived(this.canJoin && this.clip.spans.at(-1)?.ayah === this.clips[this.index + 1]?.spans[0]?.ayah);
  readonly unchecked = $derived(this.clips.filter((clip) => clip.check.length > 0));
  /** Nobody has published times for this sound, so most of them are guesses: then it is quicker to set them by hand. */
  readonly guessed = $derived(this.clips.filter((clip) => clip.check.includes('time')).length > this.clips.length / 2);
  /** Clips whose meaning is gone before it can be read. */
  readonly rushed = $derived(new Set(this.project.showTafsir ? this.clips.filter(isRushed) : []));
  /** How the chosen clip can be read when it is one of them. */
  readonly cure = $derived.by(() => (this.rushed.has(this.clip) ? cureOf(this.clips, this.clip.id, this.text) : null));
  /** True when at least one of them can be read after it is joined with a neighbour. */
  readonly canCure = $derived.by(() => this.#cured !== this.clips);
  /** Nobody could listen to the own sound of this video, so its times are guesses. */
  readonly unheard = $derived.by(() => (this.#unheard?.key === this.project.sound.blob ? this.#unheard : null));
  readonly canUndo = $derived.by(() => this.#past.length > 0);
  readonly canRedo = $derived.by(() => this.#next.length > 0);

  #jumps = $state(0);
  readonly #cured = $derived.by(() => cured(this.clips, this.text));
  /** The clip that `nextCheck` went to. Whoever says there that it is right wants to see the next one. */
  #asked = '';
  #unheard = $state.raw<{ key: string; file: File; why: 'offline' | 'unable' } | null>(null);
  #past = $state.raw<Project[]>([]);
  #next = $state.raw<Project[]>([]);
  #group = '';
  #changed = 0;
  /** The sound that was there when each drag began. */
  readonly #drags = new Map<string, string>();
  /** Whether the next video was going to have the names, before somebody switched them on in this one. */
  #names: boolean | undefined;
  #timer = 0;
  #frame = 0;
  #until: number | null = null;
  #player = new Player();
  #stop = new AbortController();
  #deaf: () => void;
  #closed = false;

  private constructor(
    project: Project,
    readonly surah: Surah,
    readonly text: SurahText,
    sound: Blob,
    peaks: Peaks
  ) {
    this.project = project;
    this.sound = sound;
    this.peaks = peaks;
    this.selected = project.clips[0]?.id ?? '';
    this.#player.load(sound);
    this.#player.onend = () => this.#stopped();
    document.addEventListener('visibilitychange', this.#hidden);
    this.#deaf = listen(project.id, (gone) => void this.#follow(gone));
  }

  /** `onwait` hears when there is no internet for a while and something is still missing. */
  static async open(project: Project, onwait?: (waiting: boolean) => void): Promise<Studio> {
    const [surahs, text, sound] = await Promise.all([loadSurahs(), loadText(project.surah, onwait), getBlob(project.sound.blob)]);
    const surah = surahs.find((s) => s.n === project.surah);
    if (!surah || !sound || project.clips.length === 0) throw new OpenError('The project or its sound is not complete.');
    return new Studio(project, surah, text, sound, await peaksOf(project.sound.blob, sound, project.sound.length, { onwait }));
  }

  async close(): Promise<void> {
    this.#closed = true;
    this.pause();
    this.keepVoice();
    this.#deaf();
    document.removeEventListener('visibilitychange', this.#hidden);
    this.#player.destroy();
    await this.flush();
  }

  // Playback

  async play(from?: number, until: number | null = null): Promise<void> {
    if (from !== undefined) this.seek(from);
    else if (this.time >= this.project.sound.length - 0.05) this.seek(0);
    else this.#jumps++; // so the timeline comes back to the playhead
    this.#until = until; // after seek, which ends a clip that plays alone
    this.#player.rate = this.rate;
    this.#soften();
    await this.#player.play();
    this.playing = this.#player.playing;
    cancelAnimationFrame(this.#frame);
    if (this.playing) this.#frame = requestAnimationFrame(this.#tick);
  }

  pause(): void {
    this.#player.pause();
    this.#stopped();
  }

  toggle(): void {
    if (this.playing) this.pause();
    else void this.play();
  }

  /** Plays only the chosen clip, to check its time. */
  listen(): void {
    void this.play(this.clip.start, this.clip.end);
  }

  setRate(rate: number): void {
    this.rate = rate;
    this.#player.rate = rate;
  }

  seek(to: number): void {
    this.#until = null;
    this.#move(to);
    this.#select();
  }

  goTo(index: number): void {
    const clip = this.clips[Math.min(this.clips.length - 1, Math.max(0, index))];
    if (!clip) return;
    this.#until = null;
    this.#move(clip.start);
    this.selected = clip.id;
  }

  #move(to: number): void {
    const at = Math.min(this.project.sound.length, Math.max(0, to));
    this.#player.seek(at);
    this.time = at;
    this.#jumps++;
  }

  #select(): void {
    const clip = this.clips[clipAt(this.clips, this.time)];
    if (clip && clip.id !== this.selected) this.selected = clip.id;
  }

  #tick = (): void => {
    if (!this.playing) return;
    const now = this.#player.time;
    if (this.#until !== null && now >= this.#until) {
      const end = this.#until;
      this.pause();
      this.time = Math.max(0, end - 0.01);
      this.#player.seek(this.time);
      return;
    }
    this.time = now;
    this.#soften();
    this.#select();
    this.#frame = requestAnimationFrame(this.#tick);
  };

  /** The sound ends as softly as in the finished video. */
  #soften(): void {
    this.#player.volume = fadeOut(this.project.sound.length - this.time);
  }

  #stopped(): void {
    cancelAnimationFrame(this.#frame);
    this.playing = false;
    this.#until = null;
  }

  // Changes

  /**
   * A group for one drag: all that it changes is one undo step. Counted here, because the parts of the screen come and go. When another
   * voice comes meanwhile, it moves no edge any more.
   */
  newDrag(): string {
    const name = `drag-${this.#drags.size + 1}`;
    this.#drags.set(name, this.project.sound.blob);
    return name;
  }

  /** Changes with the same group become one undo step while they follow each other; a drag has its own group. */
  change(patch: Partial<Project>, group = ''): void {
    const now = performance.now();
    const same = group !== '' && group === this.#group && (group.startsWith('drag') || now - this.#changed < TYPING_PAUSE);
    if (!same) this.#past = [...this.#past.slice(1 - HISTORY), this.project];
    if (this.#next.length) this.#next = [];
    this.#group = group;
    this.#changed = now;
    this.project = { ...this.project, ...patch };
    this.#saveSoon();
  }

  /** Another look. The next video starts with the look that was used last. Choosing what is chosen already is no step to undo. */
  restyle(patch: Partial<Project>, group = ''): void {
    const old = this.project;
    const now = Object.keys(patch).map((key) => old[key as keyof Project] ?? null);
    if (JSON.stringify(now) !== JSON.stringify(Object.values(patch))) this.change(patch, group);
    this.#keepStyle(old);
  }

  #keepStyle(old: Project): void {
    const { look, format, arabic, tafsir, shift, showTafsir, showNumbers, names, font, back } = this.project;
    // A video from before the names says nothing about them. When somebody tries them there and takes that back, the next video
    // must be as it was going to be.
    if (names !== undefined && old.names === undefined) this.#names = loadPrefs().names;
    const next = names ?? (old.names === undefined ? undefined : this.#names);
    savePrefs({ look, format, arabic, tafsir, shift: shift ?? null, showTafsir, showNumbers, ...(next !== undefined && { names: next }), font: font ?? null, back });
  }

  undo(): void {
    this.#step(this.#past, this.#next, (past, next) => ((this.#past = past), (this.#next = next)));
  }

  redo(): void {
    this.#step(this.#next, this.#past, (next, past) => ((this.#next = next), (this.#past = past)));
  }

  #step(from: Project[], to: Project[], keep: (from: Project[], to: Project[]) => void): void {
    const project = from.at(-1);
    if (!project) return;
    const old = this.project;
    keep(from.slice(0, -1), [...to, old]);
    this.#show(project);
    if (STYLE.some((name) => old[name] !== project[name])) this.#keepStyle(old); // what somebody has taken back must not return in the next video
    this.#saveSoon();
  }

  #show(project: Project): void {
    const other = project.sound.blob !== this.project.sound.blob;
    this.#group = '';
    this.project = project;
    if (other) this.#reload().catch((error: unknown) => (this.missed = error));
    if (!this.clips.some((clip) => clip.id === this.selected)) this.#select();
  }

  // A verse that the reciter says again is split and joined everywhere, so afterwards a clip can have another place in the list.
  // Only its id leads to it: the first half and a joined clip keep it.

  split(word?: number): void {
    if (this.#parted(splitClip(this.clips, this.clip.id, this.text, this.project.timings, this.peaks, word)) && this.time >= this.clip.end) this.#select();
  }

  /** Splits the chosen clip where the person points in its Kurdish text, and stays with the first half. False when `caret` is not between two words. */
  splitAt(caret: number): boolean {
    return this.#parted(splitAt(this.clips, this.clip.id, caret, this.text, this.project.timings, this.peaks));
  }

  #parted(clips: Clip[]): boolean {
    if (clips === this.clips) return false;
    const before = new Set(this.clips.map(({ id }) => id));
    const { id } = this.clip;
    this.change({ clips });
    this.selected = id;
    this.#light([id, ...clips.filter((clip) => !before.has(clip.id)).map((clip) => clip.id)]);
    return true;
  }

  join(): void {
    const { id, start } = this.clip;
    const clips = joinNext(this.clips, id, this.text);
    if (clips === this.clips) return;
    this.change({ clips });
    // The same words twice in a row become one clip, and it has the id of the first.
    this.selected = clips.some((clip) => clip.id === id) ? id : (clips[clipAt(clips, start)]?.id ?? '');
    this.#light([this.selected]);
  }

  /** Puts the chosen clip on one screen with the neighbour that makes its meaning readable. */
  joinCure(): void {
    if (this.cure) this.#joined(this.cure.clips);
  }

  /** The same for all clips at once. */
  cureAll(): void {
    if (this.canCure) this.#joined(this.#cured);
  }

  #joined(clips: Clip[]): void {
    const old = new Set(this.clips);
    const { start, end } = this.clip;
    this.change({ clips });
    this.selected = clips[clipAt(clips, (start + end) / 2)]?.id ?? '';
    this.#light(clips.filter((clip) => !old.has(clip)).map(({ id }) => id));
  }

  /** `snap`: how far, in seconds, the edge may jump to a quiet place in the sound. */
  edge(side: 'start' | 'end', to: number, snap = 0, group = ''): void {
    const sound = this.#drags.get(group);
    if (sound !== undefined && sound !== this.project.sound.blob) return; // another voice came under the finger, and `to` is a second of the old one
    const at = snap > 0 ? quietest(this.peaks, to, snap) : to;
    const clips = moveEdge(this.clips, this.selected, side, at, this.project.sound.length);
    if (clips === this.clips) return;
    this.change({ clips }, group);
    if (this.playing) return;
    if (side === 'start') this.#move(this.clip.start);
    else if (this.time < this.clip.start || this.time > this.clip.end) this.#move(this.clip.end - 0.01);
  }

  /** Moves an edge by a little, in seconds. A playing video then stays with this clip, so the next press moves the same edge. */
  nudge(side: 'start' | 'end', by: number): void {
    this.edge(side, this.clip[side] + by, 0, `step-${side}`);
    if (this.playing) this.#until = this.clip.end;
  }

  write(id: string, text: string): void {
    this.change({ clips: setText(this.clips, id, text) }, `text:${id}`);
  }

  /** The person makes one text of the chosen clip larger or smaller. The sizes for the whole video change with `restyle`. */
  resize(which: keyof Sizes, to: Sizes): void {
    const clips = setSize(this.clips, this.clip.id, to);
    if (clips !== this.clips) this.change({ clips }, `${which}:${this.clip.id}`);
  }

  /** The person moves the texts: in the whole video, or only in the clip with this id. */
  shift(id: string | null, to: Shifts, group = ''): void {
    if (id === null) return this.restyle({ shift: isUsual(to) ? null : to }, group);
    const clips = setShift(this.clips, id, to);
    if (clips !== this.clips) this.change({ clips }, group);
  }

  /** No clip has a place of its own any more. */
  dropShifts(): void {
    const clips = dropShifts(this.clips);
    if (clips !== this.clips) this.change({ clips });
  }

  /** Gives the Kurdish words after `caret` to the next part of the same verse. False when there is none, no word before or after `caret`, or when some of them belong to the verse before. */
  passOn(caret: number): boolean {
    const clips = passOn(this.clips, this.clip.id, caret, this.text);
    if (clips === this.clips) return false;
    this.change({ clips });
    this.#light([this.clip.id, clips[this.index + 1]?.id ?? '']);
    return true;
  }

  /** To the next clip that nobody has looked at. */
  nextCheck(): void {
    this.#asked = this.#goToNext(this.unchecked)?.id ?? '';
  }

  /** To the next clip whose meaning is gone too quickly. */
  nextRushed(): void {
    this.#goToNext([...this.rushed]);
  }

  /** After the last one comes the first again. */
  #goToNext(clips: Clip[]): Clip | undefined {
    const next = clips.find((clip) => this.clips.indexOf(clip) > this.index) ?? clips[0];
    if (next) this.goTo(this.clips.indexOf(next));
    return next;
  }

  approve(what: 'time' | 'text'): void {
    this.change({ clips: approve(this.clips, this.selected, what) });
    if (this.#asked === this.selected && this.clip.check.length === 0) this.nextCheck();
  }

  /**
   * Another reciter or the person's own file under the same clips. It goes on loading while the person works on something else.
   * `again`: nobody could listen to this file before.
   */
  async changeVoice(voice: Reciter | File, again = false): Promise<void> {
    this.keepVoice();
    if (!(voice instanceof File) && voice.key === this.project.sound.reciter) return;
    const { signal } = this.#stop;
    const { surah, first, last, format, timings: old } = this.project;
    const report = (step: Step): void => {
      if (!signal.aborted) this.coming = { voice, step };
    };
    report({ name: voice instanceof File ? 'own' : 'sound', done: 0 });
    try {
      const { blob, length, peaks, timings, unsure, deaf } = await loadVoice({ surah, first, last, basmala: old[0]?.ayah === 0, voice }, report, signal, null, again);
      if (again && deaf) return this.keepVoice(); // the times may have been set by hand in the meantime
      const key = `sound-${crypto.randomUUID()}`;
      await putBlob(key, blob);
      await keepPeaks(key, peaks);
      letGo();
      if (signal.aborted) return;
      this.coming = null;
      this.#unheard = voice instanceof File && deaf ? { key, file: voice, why: deaf } : null;
      this.pause();
      this.change({ sound: soundOf(voice, length, key), timings, clips: doubt(retime(this.clips, this.text, timings, format, peaks), unsure) });
      this.#hear(blob, peaks);
    } catch (error) {
      if (signal.aborted) return;
      this.keepVoice(); // one part has failed, and nobody needs what the others are still loading
      this.missed = error;
    }
  }

  /** Stays with the voice of now, also when another one is on its way. */
  keepVoice(): void {
    this.#stop.abort();
    this.#stop = new AbortController();
    this.coming = null;
    this.missed = null;
  }

  /** The project has gone back to another sound. */
  async #reload(): Promise<void> {
    this.pause();
    const { blob, length } = this.project.sound;
    const sound = await getBlob(blob);
    if (!sound) throw new OpenError('The sound is not on this device any more.');
    const peaks = await peaksOf(blob, sound, length);
    if (blob === this.project.sound.blob) this.#hear(sound, peaks);
  }

  #hear(sound: Blob, peaks: Peaks): void {
    this.sound = sound;
    this.peaks = peaks;
    this.#player.load(sound);
    if (!this.clips.some((clip) => clip.id === this.selected)) this.selected = this.clips[0]?.id ?? '';
    this.#move(this.clip.start);
  }

  #light(ids: string[]): void {
    const fresh = new Set(ids);
    this.fresh = fresh;
    setTimeout(() => {
      if (this.fresh === fresh) this.fresh = new Set();
    }, 900);
  }

  // Saving

  #saveSoon(): void {
    this.saved = 'soon';
    this.#flushIn(SAVE_AFTER);
  }

  #flushIn(wait: number): void {
    clearTimeout(this.#timer);
    if (!this.#closed) this.#timer = window.setTimeout(() => void this.flush(), wait);
  }

  async flush(): Promise<void> {
    if (this.saved === 'yes' || this.gone) return;
    clearTimeout(this.#timer);
    const { project } = this;
    try {
      await saveProject(project);
      tell(project.id);
      this.notSaved = null;
      if (this.project === project) this.saved = 'yes';
    } catch (error) {
      this.notSaved = error;
      this.saved = 'no';
      this.#flushIn(TRY_AGAIN);
    }
  }

  /** Another tab has saved or deleted this video. Changes that are not saved yet stay: they are saved in a moment, and then the other tab follows. */
  async #follow(gone: boolean): Promise<void> {
    this.gone ||= gone;
    const project = gone ? undefined : await getProject(this.project.id);
    if (!project || this.#closed || this.saved !== 'yes') return;
    this.#past = [...this.#past.slice(1 - HISTORY), this.project];
    this.#next = [];
    this.#show(project);
  }

  #hidden = (): void => {
    if (document.visibilityState === 'hidden') void this.flush();
  };
}
