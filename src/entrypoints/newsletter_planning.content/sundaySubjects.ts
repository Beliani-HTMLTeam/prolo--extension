import { extractSundaySubjects } from './logic';

/** Sunday newsletter subject lines (all languages), same sheet tab the old extension used. */
const SUNDAY_SUBJECTS_URL =
  'https://docs.google.com/spreadsheets/d/1RcsQspit0B3b3xX1NwZ9RWnUzZrkoVDULu2cnPMZ04U/gviz/tq?tqx=out:json&gid=1224674314';

type GvizResponse = { table?: { rows?: { c: ({ v?: unknown } | null)[] }[] } };

export async function loadSundaySubjects(signal?: AbortSignal): Promise<Set<string>> {
  const response = await fetch(SUNDAY_SUBJECTS_URL, { signal });
  if (!response.ok) throw new Error(`Sunday subject sheet: HTTP ${response.status}`);
  const text = await response.text();
  // gviz wraps the JSON: /*O_o*/ google.visualization.Query.setResponse({...});
  const json = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)) as GvizResponse;
  const cells = (json.table?.rows ?? []).map(row => row.c.map(cell => cell?.v ?? ''));
  const subjects = extractSundaySubjects(cells);
  if (subjects.size === 0) throw new Error('Sunday subject sheet is empty');
  return subjects;
}
