import { useState } from 'react';
import { Icon } from '@iconify/react';
import clsx from 'clsx';
import { toast } from 'sonner';
import base from '@/entrypoints/issue_list.content/list.module.scss';
import { useBanner, type Banner } from './context';
import { DeviceChoice, devicesOf, type Shown } from './DeviceChoice';
import { Frame, useWidth } from './Frame';
import { codeField, codeOf, DEVICES, fieldName, MAIN_MEDIA, mediaName, type Device } from './model';
import { openServerPreview } from './native';
import { buildPreview, clampWidth, MAX_WIDTH, MIN_WIDTH, SIZES } from './render';
import styles from './page.module.scss';

const VIEWS = { one: 'One size', sizes: 'All sizes', languages: 'All languages' } as const;
type View = keyof typeof VIEWS;

const DEVICE_LABELS: Record<Device, string> = { desktop: 'Desktop version', mobile: 'Mobile version' };

/** Banners without anything per language have only the main image. */
const hasOnlyMain = ({ page, native }: Banner) =>
  !DEVICES.some(device =>
    page.languages.some(
      language =>
        page.media[mediaName(device, language)] || native.values[fieldName(codeField(device), language)]?.trim(),
    ),
  );

function render(banner: Banner, device: Device, language: string, play: boolean): string | null {
  const { values } = banner.native;
  const { media } = banner.page;
  return buildPreview({
    code: values[fieldName(codeField(device), language)] ?? '',
    text: values[fieldName('banner_text', language)] ?? '',
    textColor: values.color ?? '',
    backgroundDesktop: values.desktop_carousel_background ?? '',
    backgroundMobile: values.mobile_carousel_background ?? '',
    media: media[mediaName(device, language)] ?? (hasOnlyMain(banner) ? media[MAIN_MEDIA] : null) ?? null,
    play,
  });
}

type PreviewProps = { language: string; onLanguage: (language: string) => void };

export const Preview = ({ language, onLanguage }: PreviewProps) => {
  const banner = useBanner();
  const { form, page } = banner;
  const [view, setView] = useState<View>('one');
  const [width, setWidth] = useState(1366);
  /** `null`: the version follows the size. */
  const [picked, setPicked] = useState<Device | null>(null);
  /** All languages: which versions, and the size of each. */
  const [shown, setShown] = useState<Shown>('both');
  const [widths, setWidths] = useState<Record<Device, number>>({ desktop: 1366, mobile: 390 });
  const [typed, setTyped] = useState<string | null>(null);
  const [stage, stageWidth] = useWidth<HTMLDivElement>();

  const deviceFor = (size: number): Device =>
    picked ?? SIZES.find(item => item.width === size)?.device ?? (size < 768 ? 'mobile' : 'desktop');
  const isLanguages = view === 'languages';
  const device = !isLanguages ? deviceFor(width) : shown === 'both' ? 'desktop' : shown;
  const code = codeOf(language);

  const pickWidth = (next: number, version: Device) => {
    if (isLanguages) setWidths(current => ({ ...current, [version]: next }));
    else setWidth(next);
  };
  const applyTyped = () => {
    if (typed !== null && typed.trim() !== '') pickWidth(clampWidth(Number(typed)), device);
    setTyped(null);
  };

  const show = (size: number, shown: number, name: string, item: string, version: Device) => {
    const html = render(banner, version, item, view === 'one');
    if (html === null) return <p className={styles.nothing}>No {version} image or code</p>;
    return <Frame key={version} html={html} width={size} shownWidth={shown} title={`${name}, ${size} px`} />;
  };

  const tileWidth = (size: number) => Math.min(size, size < 768 ? 240 : Math.min(460, stageWidth));
  // next to each other, two languages in a row on a usual screen
  const pairWidth = (version: Device) =>
    Math.min(widths[version], version === 'mobile' ? 180 : Math.min(400, Math.max(120, stageWidth - 190)));
  const languageWidth = (version: Device) => (shown === 'both' ? pairWidth(version) : tileWidth(widths[version]));

  return (
    <section className={styles.card} aria-label="Preview">
      <div className={styles.bar}>
        <h2>Preview {!isLanguages && code}</h2>
        <div className={base.segments} role="group" aria-label="View">
          {(Object.keys(VIEWS) as View[]).map(item => (
            <button key={item} type="button" aria-pressed={view === item} onClick={() => setView(item)}>
              {VIEWS[item]}
            </button>
          ))}
        </div>
        {isLanguages ? (
          <DeviceChoice label="Version of the banners" value={shown} onChange={setShown} />
        ) : (
          <div className={base.segments} role="group" aria-label="Version of the banner">
            <button
              type="button"
              aria-pressed={picked === null}
              title="Mobile version up to 767 px, desktop version above"
              onClick={() => setPicked(null)}
            >
              By size
            </button>
            {DEVICES.map(item => (
              <button key={item} type="button" aria-pressed={picked === item} onClick={() => setPicked(item)}>
                {DEVICE_LABELS[item]}
              </button>
            ))}
          </div>
        )}
        <button
          type="button"
          className={clsx(base.textButton, styles.end)}
          title="Opens the preview of the classic page in a new tab, filled in by the server"
          onClick={() => {
            if (!openServerPreview(form, device, language)) toast.error('The page has no preview for this language.');
          }}
        >
          Server preview
        </button>
      </div>

      {view !== 'sizes' && (
        <div className={styles.sizes}>
          {SIZES.filter(size => !isLanguages || devicesOf(shown).includes(size.device)).map(size => (
            <button
              key={size.id}
              type="button"
              aria-pressed={(isLanguages ? widths[size.device] : width) === size.width}
              title={`${size.label}, ${size.width} px`}
              onClick={() => pickWidth(size.width, size.device)}
            >
              {size.label} <span>{size.width}</span>
            </button>
          ))}
          {!(isLanguages && shown === 'both') && (
            <label className={styles.width}>
              <input
                type="number"
                min={MIN_WIDTH}
                max={MAX_WIDTH}
                aria-label="Width of the preview in pixels"
                value={typed ?? (isLanguages ? widths[device] : width)}
                onChange={event => setTyped(event.target.value)}
                onBlur={applyTyped}
                onKeyDown={event => event.key === 'Enter' && applyTyped()}
              />
              px
            </label>
          )}
        </div>
      )}

      <div ref={stage} className={styles.stage}>
        {stageWidth > 0 && view === 'one' && (
          <figure>
            {show(width, stageWidth, `Banner ${code}`, language, device)}
            <figcaption>
              {width} px, {device} version
              {stageWidth < width && `, shown at ${Math.round((stageWidth / width) * 100)}%`}
            </figcaption>
          </figure>
        )}
        {stageWidth > 0 && view === 'sizes' && (
          <div className={styles.tiles}>
            {SIZES.map(size => (
              <figure key={size.id} style={{ width: tileWidth(size.width) }}>
                {show(size.width, tileWidth(size.width), `Banner ${code}`, language, deviceFor(size.width))}
                <figcaption>
                  <button
                    type="button"
                    className={base.textButton}
                    onClick={() => {
                      setWidth(size.width);
                      setView('one');
                    }}
                  >
                    {size.label}
                  </button>
                  {size.width} px, {deviceFor(size.width)} version
                </figcaption>
              </figure>
            ))}
          </div>
        )}
        {stageWidth > 0 && isLanguages && (
          <div className={styles.tiles}>
            {page.languages.map(item => (
              <figure key={item}>
                <div className={styles.versions}>
                  {devicesOf(shown).map(version => (
                    <div key={version} style={{ width: languageWidth(version) }}>
                      {show(
                        widths[version],
                        languageWidth(version),
                        `Banner ${codeOf(item)} ${version}`,
                        item,
                        version,
                      )}
                    </div>
                  ))}
                </div>
                <figcaption>
                  <button type="button" className={base.textButton} onClick={() => onLanguage(item)}>
                    {codeOf(item)}
                  </button>
                  {item === language && <Icon icon="mdi:pencil" width="12" height="12" aria-label="Open below" />}
                </figcaption>
              </figure>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
