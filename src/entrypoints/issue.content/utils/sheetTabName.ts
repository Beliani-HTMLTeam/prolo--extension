/**
 * Google Sheets allows : \ / ? * [ ] in tab names, xlsx does not. The sheets backend reads the xlsx export, so its
 * `/dynamic/<year>/<tab>` routes only know the name without them, while `resolveTabName` / `getCachedTabs` return
 * the original one ("13.01.27 - Rugs: warm floors for winter" → "13.01.27 - Rugs warm floors for winter").
 */
export const cleanSheetTabName = (tabName: string): string => tabName.replace(/[:\\/?*[\]]/g, '').trim();
