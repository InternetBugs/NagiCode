// Portraits the extension ships for the built-in companions; custom ones arrive from the server.
const builtIn = {
  iroha: "idle.webp",
  hare: "hare-idle.webp",
  ibuki: "ibuki-idle.webp",
  mari: "mari-idle.webp",
};
const loaded = new Map();

function load(file) {
  let pending = loaded.get(file);
  if (!pending) {
    pending = fetch(chrome.runtime.getURL(file))
      .then((response) => response.arrayBuffer())
      .then((buffer) => {
        const bytes = new Uint8Array(buffer);
        let binary = "";
        for (let offset = 0; offset < bytes.length; offset += 0x8000)
          binary += String.fromCharCode.apply(null, bytes.subarray(offset, offset + 0x8000));
        return "data:image/webp;base64," + btoa(binary);
      });
    loaded.set(file, pending);
  }
  return pending;
}

/** Data URL of a companion's idle portrait, the bundled default without one, or null when it has none. */
export function portraitOf(companion) {
  if (!companion) return load("idle.webp");
  if (companion.portrait) return Promise.resolve(companion.portrait);
  const file = builtIn[companion.id];
  return file ? load(file) : Promise.resolve(null);
}
