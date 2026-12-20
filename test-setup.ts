import "fake-indexeddb/auto";
import { afterEach } from "vitest";

// jsdom's selector engine attaches window listeners for every inert parsed
// document, retaining all of them across tests. Release only those parser-owned
// listeners at the test boundary; application listeners keep their real lifetime.
const inertListeners: [string, EventListenerOrEventListenerObject, boolean][] = [];
// Vitest's global `window` is a facade, not the window owning parsed documents.
const domWindow = (globalThis as unknown as { jsdom: { window: Window } }).jsdom.window;
const parseFromString = DOMParser.prototype.parseFromString;
DOMParser.prototype.parseFromString = function (...args) {
  const addEventListener = domWindow.addEventListener;
  domWindow.addEventListener = function (type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) {
    if (listener) inertListeners.push([type, listener, typeof options === "boolean" ? options : options?.capture ?? false]);
    return addEventListener.call(this, type, listener, options);
  };
  try {
    const parsed = parseFromString.apply(this, args);
    // jsdom 30 initializes selectors lazily. Capture their listeners while this
    // document is being created, rather than changing later selector behavior.
    parsed.querySelector(":root");
    return parsed;
  } finally {
    domWindow.addEventListener = addEventListener;
  }
};
afterEach(() => {
  for (const [type, listener, capture] of inertListeners) domWindow.removeEventListener(type, listener, capture);
  inertListeners.length = 0;
});

if (typeof globalThis.createImageBitmap === "undefined") {
  (globalThis as unknown as { createImageBitmap: typeof createImageBitmap }).createImageBitmap = async (
    _image: ImageBitmapSource,
  ): Promise<ImageBitmap> => {
    const fake = document.createElement("canvas");
    fake.width = 2;
    fake.height = 2;
    (fake as unknown as { close: () => void }).close = () => {};
    return fake as unknown as ImageBitmap;
  };
}
