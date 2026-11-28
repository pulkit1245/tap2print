/// <reference types="jest" />
jest.mock("expo-crypto", () => {
  const nodeCrypto = require("crypto");
  return {
    getRandomBytes: (length: number) => new Uint8Array(nodeCrypto.randomBytes(length)),
    getRandomBytesAsync: async (length: number) =>
      new Uint8Array(nodeCrypto.randomBytes(length)),
    randomUUID: () => nodeCrypto.randomUUID(),
    digest: async (_algorithm: string, data: Uint8Array) =>
      new Uint8Array(nodeCrypto.createHash("sha256").update(data).digest()).buffer
  };
});

jest.mock("expo-secure-store", () => {
  const store = new Map<string, string>();
  return {
    __store: store,
    getItemAsync: jest.fn(async (key: string) => store.get(key) ?? null),
    setItemAsync: jest.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
    deleteItemAsync: jest.fn(async (key: string) => {
      store.delete(key);
    }),
    isAvailableAsync: jest.fn(async () => true)
  };
});

jest.mock("expo-file-system", () => {
  return {
    Paths: { document: { uri: "file:///document/" } },
    File: class {},
    Directory: class {},
    FileMode: { ReadOnly: "r", WriteOnly: "w", ReadWrite: "rw" }
  };
});

jest.mock("expo-notifications", () => ({
  setNotificationHandler: jest.fn(),
  addNotificationReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  addNotificationResponseReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  getPermissionsAsync: jest.fn(async () => ({ status: "granted" })),
  requestPermissionsAsync: jest.fn(async () => ({ status: "granted" })),
  setNotificationChannelAsync: jest.fn(async () => undefined),
  getDevicePushTokenAsync: jest.fn(async () => ({ type: "android", data: "fcm-token" })),
  AndroidImportance: { DEFAULT: 3 }
}));

jest.mock("expo-screen-capture", () => ({
  preventScreenCaptureAsync: jest.fn(async () => undefined),
  allowScreenCaptureAsync: jest.fn(async () => undefined)
}));
