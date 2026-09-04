import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import ts from "typescript";

// Execute the production provider with deterministic hook/audio boundaries.
// No network fixtures or test URLs enter the production runtime map.
const require = createRequire(import.meta.url);
let cursor = 0;
const cells = [];
const cleanups = [];
const react = {
  createContext: () => ({ Provider: "provider" }),
  useRef: (value) => (cells[cursor++] ??= { current: value }),
  useState: (value) => {
    const index = cursor++;
    if (!(index in cells)) cells[index] = value;
    return [
      cells[index],
      (next) => {
        cells[index] = next;
      },
    ];
  },
  useCallback: (callback) => callback,
  useMemo: (callback) => callback(),
  useEffect: (effect) => {
    if (mounting) cleanups.push(effect());
  },
};
let mounting = true;
const audioInstances = [];
class TestAudio extends EventTarget {
  src = "";
  currentTime = 0;
  paused = true;
  pending = [];
  constructor() {
    super();
    audioInstances.push(this);
  }
  play() {
    this.paused = false;
    this.dispatchEvent(new Event("playing"));
    return new Promise((resolve, reject) =>
      this.pending.push({ resolve, reject }),
    );
  }
  pause() {
    this.paused = true;
  }
  removeAttribute() {
    this.src = "";
  }
  load() {
    this.currentTime = 0;
  }
}
const document = new EventTarget();
document.hidden = false;
const approved = new Map(
  JSON.parse(
    readFileSync(
      new URL("../src/projects/equal-love/preview-media.json", import.meta.url),
    ),
  ).map((entry) => [entry.songId, entry]),
);
const source = readFileSync(
  new URL("../src/components/PreviewAudioProvider.tsx", import.meta.url),
  "utf8",
);
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.ReactJSX,
  },
}).outputText;
const compiledModule = { exports: {} };
vm.runInNewContext(`(function(require,module,exports){${compiled}\n})`, {
  Audio: TestAudio,
  document,
  DOMException,
})(
  (id) =>
    id === "react"
      ? react
      : id === "next/navigation"
        ? { usePathname: () => "/" }
        : id === "../utils/previewMedia"
          ? { getPreviewMedia: (id) => approved.get(id) }
          : require(id),
  compiledModule,
  compiledModule.exports,
);
function render() {
  cursor = 0;
  const value = compiledModule.exports.default({ children: null }).props.value;
  mounting = false;
  return value;
}
let state = render();
assert.equal(audioInstances.length, 0, "mount must not create audio");
const [a, b, c] = [...approved.keys()];
state.startQueue([a, "unapproved", b, c]);
state = render();
assert.deepEqual(Array.from(state.queue), [a, b, c]);
const audio = audioInstances[0];
assert.equal(state.playingSongId, a);
audio.currentTime = 12;
audio.dispatchEvent(new Event("timeupdate"));
state = render();
assert.equal(state.elapsed, 12);
state.pauseResume();
state = render();
assert.equal(state.status, "paused");
audio.pending[0].reject(new DOMException("Interrupted", "AbortError"));
await Promise.resolve();
assert.equal(
  render().failedSongIds.size,
  0,
  "pause during pending play is not a media failure",
);
state.moveQueue(1);
state = render();
assert.equal(state.playingSongId, b);
assert.equal(state.status, "paused", "next preserves pause intent");
state.pauseResume();
assert.equal(render().status, "playing");
state = render();
state.moveQueue(-1);
assert.equal(render().playingSongId, a);
audio.dispatchEvent(new Event("ended"));
assert.equal(render().playingSongId, b, "ended advances in ranking order");
audio.dispatchEvent(new Event("error"));
state = render();
assert.equal(state.playingSongId, c);
assert.ok(state.failedSongIds.has(b));
audio.currentTime = 31;
audio.dispatchEvent(new Event("timeupdate"));
state = render();
assert.equal(state.playingSongId, null, "30 second cap finishes last track");
assert.equal(audio.src, "");
state.startQueue([a, c]);
state = render();
state.toggle(c);
assert.equal(render().queue.length, 0, "single preview takes over queue");
state = render();
state.startQueue([a, c]);
const late = audio.pending.at(-1);
render().moveQueue(1);
late.reject(new Error("late failure"));
await Promise.resolve();
assert.equal(
  render().playingSongId,
  c,
  "stale rejection cannot clear current track",
);
assert.equal(audioInstances.length, 1, "all playback reuses one audio element");
document.hidden = true;
document.dispatchEvent(new Event("visibilitychange"));
assert.equal(render().queue.length, 0);
assert.equal(audio.src, "");
document.hidden = false;
render().startQueue([a]);
audio.pending.at(-1).reject(new DOMException("Blocked", "NotAllowedError"));
await Promise.resolve();
assert.equal(
  render().status,
  "paused",
  "autoplay policy leaves explicit resume available",
);
assert.ok(!render().failedSongIds.has(a));
for (const cleanup of cleanups) cleanup?.();
assert.equal(audio.src, "", "unmount clears source");
audio.dispatchEvent(new Event("ended"));
assert.equal(render().playingSongId, null);
console.log(
  "Preview queue: manual start, order, cap, pause, navigation, failure, stale events, takeover, hidden tab and cleanup passed.",
);
