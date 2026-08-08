// An in-memory IndexedDB so the Dexie-backed data layer can be tested in Node.
import "fake-indexeddb/auto";

// The sync engine short-circuits when navigator.onLine is falsy. Node's global
// navigator has no `onLine`, so it is already effectively offline — this makes
// that explicit rather than incidental, and guarantees no test can reach out
// to the network.
Object.defineProperty(globalThis.navigator, "onLine", {
  value: false,
  configurable: true,
});
