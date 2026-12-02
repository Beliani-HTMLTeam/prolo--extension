import { BELIANI_MATCHES } from '@/popup-preview/matches';
import { frameRole, installShim } from '@/popup-preview/shim';

// Shop page inside a Popup Preview frame: hands the shop's overlay request the editor's code.
// Does nothing on normal browsing (not framed, or no preview role).
export default defineContentScript({
  matches: BELIANI_MATCHES,
  world: 'MAIN',
  runAt: 'document_start',
  allFrames: true,
  main() {
    const role = frameRole(location.hash, window.name, window.top !== window);
    if (role) installShim(window, role);
  },
});
