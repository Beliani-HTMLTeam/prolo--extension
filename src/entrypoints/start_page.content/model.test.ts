/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import type { ChecklistApiChecklist } from '@/entrypoints/issue.content/lib/types';
import {
  daysFromToday,
  filterIssues,
  formatAgo,
  getIssueDate,
  getIssueKind,
  getLinkButtons,
  groupByColumn,
  hasUnread,
  isMyIssue,
  isRestricted,
  splitIssueText,
  summarizeChecklists,
  updateSeen,
  type BoardIssue,
} from './model';

const issue = (fields: Partial<BoardIssue>): BoardIssue => ({ id: '1', issue: 'Task', ...fields });
const types = (...ids: string[]) => ids.map(id => ({ id, name: `type ${id}`, inactive: '0' }));
const checklist = (title: string, checkpoints: Record<string, boolean>): ChecklistApiChecklist => ({
  id: title,
  title,
  ordering: '0',
  enable_to_copy: '0',
  checkpoints: Object.entries(checkpoints).map(([description, done], index) => ({
    id: String(index),
    description,
    ordering: String(index),
    done: done ? '1' : '0',
  })),
});
const ymd = (date: Date | null) => date && [date.getFullYear(), date.getMonth() + 1, date.getDate()].join('-');

describe('checklists', () => {
  test('lists the shops without a translation', () => {
    const { translations, approvals } = summarizeChecklists([
      checklist('Newsletter Translations', { UK: true, HR: false }),
      checklist('HTML QA 2 - Planning', { 'Planning (set date)': false }),
    ]);
    expect(translations).toEqual({ missing: ['HR'], total: 2 });
    expect(approvals).toBeNull();
  });

  test('the "All translations done" sign-off is not a missing shop', () => {
    const summary = summarizeChecklists([checklist('All translations done ', { 'All translations done': false })]);
    expect(summary).toEqual({ translations: null, translationsConfirmed: false, approvals: null });
  });

  test('with A/B lists a shop is approved only when ticked in both', () => {
    const { approvals } = summarizeChecklists([
      checklist('Newsletter Testing approved A', { 'UK\thttps://x/1': true, 'PL\thttps://x/2': true }),
      checklist('Newsletter Testing approved B', { 'UK\thttps://x/3': false, 'DE\thttps://x/4': true }),
    ]);
    expect(approvals).toEqual({ missing: ['UK'], total: 3 });
  });
});

describe('issues', () => {
  test('a Sunday issue is Sunday, not a newsletter', () => {
    expect(getIssueKind(issue({ issue_type: types('1197', '1238') }))?.kind).toBe('sunday');
    expect(getIssueKind(issue({ issue_type: types('5') }))).toBeUndefined();
  });

  test('mine by solving user or by personal type', () => {
    expect(isMyIssue(issue({ solving_resp_username: 'KaKazaniecki' }), 'KaKazaniecki')).toBe(true);
    expect(isMyIssue(issue({ issue_type: types('1193') }), 'KaKazaniecki')).toBe(true);
    expect(isMyIssue(issue({ issue_type: types('1193') }), 'Unknown')).toBe(false);
  });

  test('reads the date from the title formats in use', () => {
    expect(ymd(getIssueDate(issue({ issue: 'Newsletter EOL - Wednesday 2026.12.30\nSL: 1.2.27' })))).toBe('2026-12-30');
    expect(ymd(getIssueDate(issue({ issue: 'Sunday newsletter - 03.1.2027 SL 6' })))).toBe('2027-1-3');
    expect(ymd(getIssueDate(issue({ issue: 'CGB - 4.01.27' })))).toBe('2027-1-4');
    expect(getIssueDate(issue({ issue: 'Avatars redesign' }))).toBeNull();
  });

  test('splits title and subject line', () => {
    expect(splitIssueText('Newsletter\nSL: a\nb')).toEqual({ title: 'Newsletter', subtitle: 'SL: a b' });
  });

  test('columns keep the team order, issues their board order', () => {
    const columns = groupByColumn([
      issue({ id: '1', issue_board_column: '824', issue_board_column_name: 'OTHER' }),
      issue({
        id: '2',
        issue_board_column: '66',
        issue_board_column_name: 'HTML TASKS',
        issue_board_column_ordering: '10',
      }),
      issue({
        id: '3',
        issue_board_column: '66',
        issue_board_column_name: 'HTML TASKS',
        issue_board_column_ordering: '9',
      }),
      issue({ id: '4', issue_board_column: '64', issue_board_column_name: 'CAMPAIGN HTML' }),
    ]);
    expect(columns.map(({ title, issues }) => [title, issues.map(({ id }) => id)])).toEqual([
      ['CAMPAIGN HTML', ['4']],
      ['HTML TASKS', ['3', '2']],
      ['OTHER', ['1']],
    ]);
  });

  test('filters combine', () => {
    const issues = [
      issue({ id: '1', issue: 'Newsletter Sofas', solving_resp_username: 'A', issue_type: types('1197') }),
      issue({ id: '2', issue: 'Banner Sofas', solving_resp_username: 'B', issue_type: types('1192') }),
    ];
    const ids = (filter: object) =>
      filterIssues(issues, { query: '', mineOnly: false, solver: '', kind: '', ...filter }, 'A').map(({ id }) => id);
    expect(ids({ query: 'sofas' })).toEqual(['1', '2']);
    expect(ids({ query: 'SOFAS news' })).toEqual(['1']);
    expect(ids({ mineOnly: true })).toEqual(['1']);
    expect(ids({ solver: 'B', kind: 'banners' })).toEqual(['2']);
    expect(ids({ solver: 'B', kind: 'newsletter' })).toEqual([]);
  });

  test('unfilled link fields give no button', () => {
    const field = (name: string, value: string) => ({ id: name, name, value });
    const buttons = getLinkButtons(
      issue({
        additional_fields: {
          group: [
            field('SA Details link ', '---'),
            field('Campaign dropbox', 'https://www.dropbox.com/a'),
            field('Figma link', 'javascript:alert(1)'),
          ],
        },
      }),
    );
    expect(buttons.map(({ label, url }) => [label, url])).toEqual([['Dropbox', 'https://www.dropbox.com/a']]);
  });
});

test('an issue the account may not see does not break the board', () => {
  // as sent by the server: its place on the board, but no text, status or people
  const stub = {
    id: '308602',
    issue_board_column: '253',
    issue_board_column_name: 'RECURRING',
    issue_board_column_ordering: 0,
    no_access: 1,
  } as unknown as BoardIssue;
  const issues = [stub, issue({ id: '2', issue_board_column: '64', issue_board_column_name: 'CAMPAIGN HTML' })];
  const search = (query: string) =>
    filterIssues(issues, { query, mineOnly: false, solver: '', kind: '' }, 'A').map(({ id }) => id);

  expect(issues.map(isRestricted)).toEqual([true, false]);
  expect(isRestricted(issue({ issue: '' }))).toBe(false);
  expect(groupByColumn(issues).map(({ title }) => title)).toEqual(['CAMPAIGN HTML', 'RECURRING']);
  expect(search('3086')).toEqual(['308602']);
  expect(search('undefined')).toEqual([]);
  expect(hasUnread(stub, updateSeen({}, issues, 'Me'))).toBe(false);
});

test('comments: first sight and my own are read, later ones are unread', () => {
  const at = (date: string, name = 'Someone') =>
    issue({ last_comment_added_date: date, last_comment_added_name: name });
  const first = updateSeen({}, [at('2026-12-29 10:00:00')], 'Me');
  expect(hasUnread(at('2026-12-29 10:00:00'), first)).toBe(false);

  const later = at('2026-12-29 11:00:00');
  expect(hasUnread(later, updateSeen(first, [later], 'Me'))).toBe(true);

  const own = at('2026-12-29 12:00:00', 'Me');
  expect(hasUnread(own, updateSeen(first, [own], 'Me'))).toBe(false);
});

test('relative dates', () => {
  expect(daysFromToday(new Date(2027, 0, 1), new Date(2026, 11, 31, 23, 30))).toBe(1);
  const now = new Date(2026, 11, 29, 12, 0);
  expect(formatAgo(new Date(2026, 11, 29, 11, 15), now)).toBe('45m');
  expect(formatAgo(new Date(2026, 11, 27, 11, 0), now)).toBe('2d');
});
