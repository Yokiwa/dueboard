import { installOpenHere } from '../visits/frame/openHere';

// Added to a frame of DueBoard's frame host by the frame reader, to run in the page's own world: a page that would open
// the assignment in a new tab opens it in this frame instead. Does nothing in a normal tab. (On Chrome the early copy,
// open-here-early, has usually installed it already.)
export default defineUnlistedScript(() => {
  if (window.top === window) return;
  installOpenHere(window);
  document.addEventListener('dueboard:open-pearson-homework', (event) => {
    const link = event.target;
    if (!(link instanceof HTMLAnchorElement) || location.hostname !== 'mylab.pearson.com' ||
      !/^\/student\/doassignments\.aspx$/i.test(location.pathname)) return;
    const action = link.getAttribute('href')?.match(/^javascript:\s*doHomework\((\d+)((?:\s*,\s*(?:true|false))*)\s*\)\s*;?$/i);
    const myLab = window as Window & { doHomework?: (id: number, ...options: boolean[]) => void };
    if (!action || typeof myLab.doHomework !== 'function') return;
    // JavaScript links clicked from the isolated reader do not run in the hidden frame.
    // Call the exact, validated homework handler in MyLab's page world.
    const options = (action[2]?.match(/true|false/gi) ?? []).map((value) => value.toLowerCase() === 'true');
    myLab.doHomework(Number(action[1]), ...options);
  });
});
