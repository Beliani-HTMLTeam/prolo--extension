const RULES = 'shop_cat';

/** Turns the rule that opens categories in the light page on or off, see `shop_cat.content/page/location.ts`. */
export async function handleSetShell({ enabled }: { enabled?: boolean }) {
  await browser.declarativeNetRequest.updateEnabledRulesets(
    enabled ? { enableRulesetIds: [RULES] } : { disableRulesetIds: [RULES] },
  );
}
