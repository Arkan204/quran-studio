<script lang="ts">
  import { showings } from '../lib/edit';
  import type { Which } from '../lib/render/place';
  import { language } from '../lib/words.svelte';
  import Icon from '../ui/Icon.svelte';
  import type { IconName } from '../ui/icons';
  import { byKey } from '../ui/keys';
  import { nameOf } from '../ui/label';
  import { repeats } from '../ui/repeats';
  import type { Placing } from './placing.svelte';

  let { placing }: { placing: Placing } = $props();
  const { t } = $derived(language);
  const studio = $derived(placing.studio);
  let usual: HTMLButtonElement;
  /** A part that the reciter says again moves everywhere, so it has the name of its first showing. */
  const part = $derived(showings(studio.clips, studio.clip.id)[0] ?? studio.clip);
  const hint = $derived(studio.clips.length === 1 ? t.moveOnly : placing.whole ? t.moveAll : t.moveOne(nameOf(part, studio.clips)));
  const texts = $derived<[Which, string][]>([['both', t.bothTexts], ['arabic', t.ayah], ['tafsir', t.meaning]]);
  const arrows = $derived<[IconName, string, number, number][]>([['left', t.moveLeft, -1, 0], ['up', t.moveUp, 0, -1], ['down', t.moveDown, 0, 1], ['right', t.moveRight, 1, 0]]);

  function likeTheOthers(event: MouseEvent): void {
    // This button goes away with its note. Who works with the keys goes on beside it, or the next Space would start the video.
    if (byKey(event)) usual.focus();
    studio.dropShifts();
  }
</script>

{#snippet choice(name: string, on: boolean, run: () => void, disabled = false)}
  <button class="tap" aria-pressed={on} {disabled} onclick={run}>{name}</button>
{/snippet}

<div class="place scroll">
  {#if studio.clips.length > 1}
    <div class="choices" role="group" aria-label={t.moveWhere}>
      {@render choice(t.wholeVideo, placing.whole, () => (placing.whole = true))}
      {@render choice(t.thisPart, !placing.whole, () => (placing.whole = false))}
    </div>
  {/if}
  {#if placing.two}
    <div class="choices" role="group" aria-label={t.moveWhat}>
      {#each texts as [which, name] (which)}
        {@render choice(name, placing.which === which, () => (placing.which = which), !placing.has(which))}
      {/each}
    </div>
  {/if}
  <div class="moves">
    <div class="arrows" role="group" dir="ltr" aria-label={t.texts}>
      {#each arrows as [icon, name, right, down] (icon)}
        <button class="tap" aria-label={name} title={name} {@attach repeats((again) => placing.step(right, down, { again }))}><Icon name={icon} size={18} /></button>
      {/each}
    </div>
    <button class="usual tap" bind:this={usual} aria-disabled={placing.isUsual} onclick={() => placing.reset()}><Icon name="reset" size={16} /><span>{t.usualPlace}</span></button>
  </div>
  <!-- Always one note in the same room: on a phone, a longer list would push the picture away under the finger that moves the text. -->
  {#if placing.whole && placing.own > 0}
    <p>{t.ownPlaces(language.num(placing.own))} <button class="link" onclick={likeTheOthers}>{t.dropPlaces}</button></p>
  {:else if placing.covered.length > 0}
    <p class="covered" role="status"><Icon name="warning" size={16} />{t.covered}</p>
  {:else}
    <p>{hint}</p>
  {/if}
</div>

<style>
  .place { flex: 1; min-height: 0; padding: 12px 16px 14px; display: flex; flex-direction: column; gap: 12px; font-size: 13px; }
  .choices { flex: none; display: flex; gap: 3px; padding: 3px; border-radius: var(--r-m); background: var(--well); border: 1px solid var(--edge); }
  .choices button { flex: 1 1 0; min-width: 0; height: 34px; padding: 0 4px; text-align: center; white-space: nowrap; border-radius: var(--r-s); color: var(--dim); }
  /* `:enabled` makes it stronger than the ground that every button gets under the mouse: on that one, nobody could read these letters. */
  .choices button[aria-pressed='true']:enabled { background: var(--lite); color: var(--on-lite); font-weight: 700; }
  .moves { flex: none; display: flex; flex-direction: column; gap: 6px; }
  .arrows { display: flex; gap: 6px; }
  .arrows button { flex: 1; height: 38px; display: grid; place-items: center; border-radius: var(--r-m); border: 1px solid var(--edge); user-select: none; -webkit-user-select: none; }
  .usual { align-self: flex-start; height: 34px; margin-inline-start: -8px; padding: 0 8px; display: flex; align-items: center; gap: 7px; border-radius: var(--r-m); white-space: nowrap; }
  .usual[aria-disabled='true'] { cursor: default; color: var(--mute); }
  p { color: var(--dim); }
  .covered { display: flex; align-items: center; gap: 8px; color: var(--warn); }
  .link { color: var(--ink); text-decoration: underline; text-underline-offset: 5px; }
  @media (pointer: coarse) {
    .place { padding-block: 8px; gap: 8px; }
    .choices { padding: 0; }
    .choices button, .arrows button, .usual, .link { height: 44px; }
    p { min-height: 44px; align-content: center; }
  }
  /* The sheet of a phone is wide and low. */
  @media (max-width: 1000px) {
    .moves { flex-direction: row; justify-content: space-between; gap: 4px; }
    .arrows { flex: 0 1 194px; }
    .usual { flex: none; align-self: center; height: 44px; margin: 0; }
  }
  @media (max-width: 350px) { .usual :global(svg) { display: none; } }
</style>
