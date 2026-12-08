export type PageMaster = {
  id: string;
  index: number;
  packshot?: string;
  colorImage?: string;
  saHref?: string;
};

export function readPageMasters(root: ParentNode = document): PageMaster[] {
  const rows = [...root.querySelectorAll<HTMLTableRowElement>("tr[id^='row-']")];
  const seen = new Set<string>();
  const masters: PageMaster[] = [];

  for (const row of rows) {
    const id = row.id.slice('row-'.length).trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);

    const images = [...row.querySelectorAll('img')].map(img => img.src).filter(Boolean);
    const packshot = images.find(src => src.includes('_type_whitesh_image'));
    const colorImage = images.find(src => src.includes('_type_color_image'));
    const known = packshot || colorImage;
    const link = row.cells[2]?.querySelector('a') ?? row.querySelector<HTMLAnchorElement>('a[href]');

    masters.push({
      id,
      index: masters.length,
      packshot: known ? packshot : images[0],
      colorImage: known ? colorImage : images[1],
      saHref: link?.href || undefined,
    });
  }

  return masters;
}

export function readListKey(location: Location = window.location): string {
  const params = new URLSearchParams(location.search);
  return params.get('filter_id') ?? params.get('id') ?? `${location.pathname}${location.search}`;
}
