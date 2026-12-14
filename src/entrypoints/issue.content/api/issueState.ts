import axios from 'axios';

export type IssueState = 'open' | 'close';

export const changeIssueState = async (issueId: number, state: IssueState) => {
  const formData = new FormData();
  formData.append('fn', 'changeIssueState');
  formData.append('issue_state', state);
  formData.append('page_id', String(issueId));

  const res = await axios.post(`${window.location.origin}/js_backend.php`, formData, { withCredentials: true });

  const data = res.data as { success?: boolean; error?: unknown } | undefined;
  if (data && typeof data === 'object' && (data.success === false || data.error)) {
    throw new Error(String(data.error ?? 'Change issue state failed'));
  }
  return res.data;
};
