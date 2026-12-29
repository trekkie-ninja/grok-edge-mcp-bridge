import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  CHROME_WEB_STORE_EXTENSION_ID,
  EDGE_ADDONS_EXTENSION_ID,
  EXTENSION_ID,
  NATIVE_HOST_NAME,
  PRODUCT_DISPLAY_NAME,
  PRODUCT_NAME,
  PUBLISHER_NAME,
  allowedExtensionIds,
} from "./constants.js";

const product = JSON.parse(
  readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../product.json"), "utf8"),
) as {
  displayName: string;
  publisherName: string;
  packageName: string;
  unpackedExtensionId: string;
  edgeAddonsExtensionId: string;
  chromeWebStoreExtensionId: string;
  nativeHostName: string;
};

describe("product config", () => {
  it("keeps product.json aligned with the compiled constants", () => {
    expect(product.displayName).toBe(PRODUCT_DISPLAY_NAME);
    expect(product.publisherName).toBe(PUBLISHER_NAME);
    expect(product.packageName).toBe(PRODUCT_NAME);
    expect(product.unpackedExtensionId).toBe(EXTENSION_ID);
    expect(product.edgeAddonsExtensionId).toBe(EDGE_ADDONS_EXTENSION_ID);
    expect(product.chromeWebStoreExtensionId).toBe(CHROME_WEB_STORE_EXTENSION_ID);
    expect(product.nativeHostName).toBe(NATIVE_HOST_NAME);
  });

  it("always allows the unpacked extension id", () => {
    expect(allowedExtensionIds()).toContain(EXTENSION_ID);
  });
});
