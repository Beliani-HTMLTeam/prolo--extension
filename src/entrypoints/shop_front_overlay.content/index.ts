import { previewUrl, shopBaseUrl } from '@/popup-preview/urls';

// "Preview on shop" button on Prolo's overlay edit page: opens the Popup Preview editor on the overlay's shop
// (prolodev → www.dev.beliani.net, prod → www.beliani.<tld>) with this overlay and language loaded.
export default defineContentScript({
  matches: ['*://*.prologistics.info/shop_front_overlay.php*'],
  main() {
    const update = document.querySelector<HTMLInputElement>('input[type="submit"][name="update"]');
    const id = new URLSearchParams(location.search).get('id') ?? inputValue('id');
    const shopId = new URLSearchParams(location.search).get('shop_id') ?? inputValue('shop_id');
    if (!update || !id || !shopId) return;

    const button = document.createElement('input');
    button.type = 'button';
    button.value = 'Preview on shop';
    button.title = 'Popup preview (prolo--extension): this overlay on the real shop, desktop + mobile';
    button.style.marginLeft = '8px';
    button.addEventListener('click', () => {
      const env = location.hostname.startsWith('prolodev.') ? 'dev' : 'prod';
      const lang = currentLanguage();
      window.open(previewUrl(shopBaseUrl(env, shopId), { env, id, shopId, lang }), '_blank', 'noopener');
    });
    update.after(button);
  },
});

function inputValue(name: string): string | null {
  return document.querySelector<HTMLInputElement>(`input[name="${name}"]`)?.value || null;
}

/** First language shown on the page: selected in `lang[]`, else the first `html[<lang>]` textarea. */
function currentLanguage(): string {
  const selected = [...document.querySelectorAll<HTMLOptionElement>('select[name="lang[]"] option:checked')]
    .map(o => o.value)
    .find(v => v !== '__all__' && v !== '__none__');
  if (selected) return selected;
  const textarea = document.querySelector<HTMLTextAreaElement>('textarea[name^="html["]');
  return textarea?.name.match(/^html\[(.+)\]$/)?.[1] ?? '';
}
