<script lang="ts">
  import { isApple } from '../lib/device';
  import { language } from '../lib/words.svelte';

  const { t } = $derived(language);
  /** Without the video that is open: it is only here, in the storage of this app. */
  const address = location.origin + location.pathname;
  let copied = $state<boolean | null>(null);
  let field: HTMLInputElement;

  /** Some of these apps refuse the new way, some the old one. When both fail, the address can be seen and copied by hand. */
  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(address);
      copied = true;
    } catch {
      field.focus();
      field.setSelectionRange(0, address.length);
      copied = document.execCommand('copy');
    }
  }
</script>

<span>
  {t.inside(isApple() ? 'Safari' : 'Chrome')}
  <button onclick={copy}>{copied ? t.copied : t.copyLink}</button>
  <input class={{ sr: copied !== false }} bind:this={field} value={address} readonly dir="ltr" aria-label={t.link} tabindex={copied === false ? 0 : -1} aria-hidden={copied !== false} />
</span>

<style>
  span { position: relative; }
  button { margin: -11px -6px; padding: 11px 6px; font-weight: 700; text-decoration: underline; text-underline-offset: 5px; }
  input:not(.sr) { display: block; width: 100%; height: 40px; margin-top: 8px; padding: 0 10px; border: 1px solid var(--edge); border-radius: var(--r-s); background: var(--well); }
</style>
