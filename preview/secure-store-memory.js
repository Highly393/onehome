// Web preview only: an in-memory stand-in for expo-secure-store so the app
// can run in a browser for screenshots. Nothing is written to disk. Never
// used in iOS or Android builds (see metro.config.js).
const mem = new Map();
module.exports = {
  getItemAsync: async (k) => (mem.has(k) ? mem.get(k) : null),
  setItemAsync: async (k, v) => void mem.set(k, v),
  deleteItemAsync: async (k) => void mem.delete(k),
  isAvailableAsync: async () => true,
};
