import { describe, it, expect } from "vitest";
import {
  resolveClientFolderParent,
  PROSPECT_CLIENTS_FOLDER_ID,
  INACTIVE_CLIENTS_FOLDER_ID,
  ACTIVE_CLIENTS_FOLDER_ID,
} from "./client-folder-routing";

const ROOT = "ROOT_DRIVE_ID";

describe("resolveClientFolderParent", () => {
  it("routes Prospect to the prospect folder", () => {
    expect(resolveClientFolderParent("Prospect", ROOT)).toBe(PROSPECT_CLIENTS_FOLDER_ID);
  });

  it("routes Inactive to the inactive folder", () => {
    expect(resolveClientFolderParent("Inactive", ROOT)).toBe(INACTIVE_CLIENTS_FOLDER_ID);
  });

  it("routes Active to the shared-drive root", () => {
    expect(resolveClientFolderParent("Active", ROOT)).toBe(ROOT);
  });

  it("routes unknown / blank / null / undefined to the shared-drive root", () => {
    expect(resolveClientFolderParent("Lead", ROOT)).toBe(ROOT);
    expect(resolveClientFolderParent("", ROOT)).toBe(ROOT);
    expect(resolveClientFolderParent(null, ROOT)).toBe(ROOT);
    expect(resolveClientFolderParent(undefined, ROOT)).toBe(ROOT);
  });

  it("is case-sensitive (lowercase 'prospect' falls through to root)", () => {
    expect(resolveClientFolderParent("prospect", ROOT)).toBe(ROOT);
  });

  it("exposes the exact production folder IDs", () => {
    expect(PROSPECT_CLIENTS_FOLDER_ID).toBe("1095llhOqHGa5FWdkAhDdB7EVjigVfwzz");
    expect(INACTIVE_CLIENTS_FOLDER_ID).toBe("1oDlmVj3IN_JfqBwBd_w5TmgTGhXcNAwa");
    expect(ACTIVE_CLIENTS_FOLDER_ID).toBe("1Uvg-UqvVUUHol2RHgv55zdnBpTThd3Qw");
    expect(resolveClientFolderParent("Active")).toBe(ACTIVE_CLIENTS_FOLDER_ID);
  });
});

import { driveFolderIdFrom } from "./client-folder-routing";

describe("driveFolderIdFrom", () => {
  it("reads folder links, open?id= links and bare ids", () => {
    expect(driveFolderIdFrom("https://drive.google.com/drive/folders/1Uvg-UqvVUUHol2RHgv55zdnBpTThd3Qw?usp=sharing")).toBe("1Uvg-UqvVUUHol2RHgv55zdnBpTThd3Qw");
    expect(driveFolderIdFrom("https://drive.google.com/drive/u/0/folders/1Uvg-UqvVUUHol2RHgv55zdnBpTThd3Qw")).toBe("1Uvg-UqvVUUHol2RHgv55zdnBpTThd3Qw");
    expect(driveFolderIdFrom("https://drive.google.com/open?id=1Uvg-UqvVUUHol2RHgv55zdnBpTThd3Qw")).toBe("1Uvg-UqvVUUHol2RHgv55zdnBpTThd3Qw");
    expect(driveFolderIdFrom(" 1Uvg-UqvVUUHol2RHgv55zdnBpTThd3Qw ")).toBe("1Uvg-UqvVUUHol2RHgv55zdnBpTThd3Qw");
  });
  it("rejects anything else", () => {
    expect(driveFolderIdFrom("https://docs.google.com/document/d/abc/edit")).toBeNull();
    expect(driveFolderIdFrom("KSS folder")).toBeNull();
  });
});
