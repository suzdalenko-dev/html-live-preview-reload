(() => {
  'use strict';

  const vscode = acquireVsCodeApi();
  const frame = document.querySelector('#preview-frame');
  const locationForm = document.querySelector('#location-form');
  const locationInput = document.querySelector('#location');
  const pageSource = 'html-live-preview-reload:page';
  const controllerSource = 'html-live-preview-reload:controller';
  let currentUrl = locationInput.value;
  let pageClientReported = false;

  const saveState = () => {
    vscode.setState({ currentUrl });
  };

  const setLocation = (url) => {
    if (typeof url !== 'string' || url === '') {
      return;
    }

    currentUrl = url;
    locationInput.value = url;
    saveState();
  };

  const navigateFrame = (url) => {
    pageClientReported = false;
    setLocation(url);
    frame.src = url;
  };

  locationForm.addEventListener('submit', (event) => {
    event.preventDefault();
    vscode.postMessage({
      type: 'navigate',
      url: locationInput.value
    });
  });

  document.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-action]');

    if (button === null) {
      return;
    }

    switch (button.dataset.action) {
      case 'back':
      case 'forward':
        frame.contentWindow?.postMessage({
          action: button.dataset.action,
          source: controllerSource
        }, '*');
        break;
      case 'reload':
        navigateFrame(currentUrl);
        break;
      case 'copy':
        vscode.postMessage({ type: 'copy' });
        break;
      case 'external':
        vscode.postMessage({ type: 'openExternal' });
        break;
      default:
        break;
    }
  });

  frame.addEventListener('load', () => {
    setTimeout(() => {
      if (!pageClientReported) {
        vscode.postMessage({ active: false, type: 'pageClientStatus' });
      }

      pageClientReported = false;
    }, 50);
  });

  window.addEventListener('message', (event) => {
    if (
      event.source !== frame.contentWindow ||
      event.data?.source !== pageSource ||
      event.data.type !== 'navigation'
    ) {
      return;
    }

    pageClientReported = true;
    setLocation(event.data.href);
    vscode.postMessage({
      title: event.data.title,
      type: 'pageNavigation',
      url: event.data.href
    });
  });

  window.addEventListener('message', (event) => {
    if (event.data === null || typeof event.data !== 'object') {
      return;
    }

    switch (event.data.type) {
      case 'navigate':
        navigateFrame(event.data.url);
        break;
      case 'reload':
        navigateFrame(currentUrl);
        break;
      case 'setLocation':
        setLocation(event.data.url);
        break;
      default:
        break;
    }
  });

  const restoredState = vscode.getState();

  if (typeof restoredState?.currentUrl === 'string') {
    setLocation(restoredState.currentUrl);
  }

  vscode.postMessage({ type: 'ready' });
})();
