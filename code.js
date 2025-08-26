// code.js - corrected and safer
// Shows the UI that is embedded in ui.html (bundled into __html__ by Figma dev env)
figma.showUI(__html__, { width: 420, height: 260 });

const BACKEND = 'http://localhost:3000'; // change to your backend in production
const POLL_INTERVAL = 3000; // ms
const TIMEOUT = 5 * 60 * 1000; // ms

/** Map of sessionId => intervalId for active pollers */
const pollers = {};

console.log('Plugin main loaded.');

figma.ui.onmessage = async (msg) => {
  try {
    console.log('Received message from UI:', msg);

    if (msg.type === 'startPolling') {
      const sessionId = msg.sessionId;
      if (!sessionId) {
        console.warn('startPolling message missing sessionId');
        return;
      }
      if (pollers[sessionId]) {
        console.log('Already polling for session:', sessionId);
        return;
      }

      const startedAt = Date.now();
      pollers[sessionId] = setInterval(async () => {
        try {
          const url = `${BACKEND}/session-status?session=${encodeURIComponent(sessionId)}`;
          const res = await fetch(url, { credentials: 'include' });
          if (!res.ok) {
            console.warn('Polling received non-OK response:', res.status);
            return;
          }
          const data = await res.json();
          console.log('Polling response for', sessionId, data);

          if (data.authenticated) {
            clearInterval(pollers[sessionId]);
            delete pollers[sessionId];

            // store the short-lived server JWT and profile securely
            if (data.jwt) await figma.clientStorage.setAsync('authToken', data.jwt);
            if (data.profile) await figma.clientStorage.setAsync('authProfile', data.profile);

            figma.ui.postMessage({ type: 'loginSuccess', profile: data.profile });
            figma.notify('Logged in successfully');
            console.log('Login success handled for session', sessionId);
          } else if (Date.now() - startedAt > TIMEOUT) {
            clearInterval(pollers[sessionId]);
            delete pollers[sessionId];
            figma.ui.postMessage({ type: 'pollTimeout' });
            figma.notify('Login timed out');
            console.log('Polling timed out for session', sessionId);
          }
        } catch (pollErr) {
          console.error('Error during polling:', pollErr);
          // Post back to UI so it can show an error message too
          figma.ui.postMessage({ type: 'pollError', error: String(pollErr) });
          // do not clear the poller immediately — allow transient network issues to resolve
        }
      }, POLL_INTERVAL);

      console.log('Started polling for session:', sessionId);

    } else if (msg.type === 'loginSuccess') {
      // UI detected login and forwarded JWT/profile — ensure we persist them
      if (msg.jwt) {
        await figma.clientStorage.setAsync('authToken', msg.jwt);
      }
      if (msg.profile) {
        await figma.clientStorage.setAsync('authProfile', msg.profile);
      }
      figma.notify('Logged in (UI)');
      console.log('Stored JWT/profile from UI.');

    } else if (msg.type === 'logout') {
      // Clear stored tokens/profile
      await figma.clientStorage.deleteAsync('authToken');
      await figma.clientStorage.deleteAsync('authProfile');

      // Cancel any running pollers (optional)
      Object.keys(pollers).forEach(k => {
        clearInterval(pollers[k]);
        delete pollers[k];
      });

      figma.ui.postMessage({ type: 'clearUI' });
      figma.notify('Logged out');
      console.log('User logged out, clientStorage cleared.');

    } else if (msg.type === 'pollTimeout') {
      figma.notify('Login timed out (UI)');
      console.log('UI signalled poll timeout.');

    } else if (msg.type === 'pollError') {
      figma.notify('Network error while polling (UI)');
      console.log('UI signalled poll error:', msg.error);

    } else {
      console.log('Unknown message type from UI:', msg.type);
    }
  } catch (err) {
    console.error('Unhandled error in figma.ui.onmessage handler:', err);
    figma.notify('An internal plugin error occurred. Check console.');
  }
};
