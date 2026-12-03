import { describe, expect, it } from "vitest";
import { folderTreeFromRows } from "./sheet-folder-tree";

describe("folderTreeFromRows", () => {
  it("nests levels, skips the root row and rows not included", () => {
    const tree = folderTreeFromRows([
      ["[Root]", "", "", "Yes"],
      ["01 📋 Admin", "01 - Contracts & SOWs", "", "Yes"],
      ["01 📋 Admin", "02 - Billing", "", "No"],
      ["03 🗂️ Client Resources", "03 - Images", "Product Images", "Yes"],
      ["03 🗂️ Client Resources", "03 - Images", "Team / People", "yes"],
      ["99 🗄️ Archive", "", "", "Yes"],
      ["", "", "", ""],
    ]);
    expect(tree.map((n) => n.name)).toEqual(["01 📋 Admin", "03 🗂️ Client Resources", "99 🗄️ Archive"]);
    expect(tree[0].children?.map((n) => n.name)).toEqual(["01 - Contracts & SOWs"]);
    const images = tree[1].children?.[0];
    expect(images?.name).toBe("03 - Images");
    expect(images?.children?.map((n) => n.name)).toEqual(["Product Images", "Team / People"]);
    expect(tree[2].children).toBeUndefined();
    expect(tree[1].type).toBe("client_resources");
  });
});

import { folderPreviewFromRows } from "./sheet-folder-tree";

describe("folderPreviewFromRows", () => {
  it("lists every Level 1 folder with its rows marked included or not", () => {
    const p = folderPreviewFromRows([
      ["[Root]", "", "", "Yes"],
      ["01 📋 Admin", "01 - Contracts & SOWs", "", "Yes"],
      ["01 📋 Admin", "02 - Billing", "", "No"],
      ["10 🧪 Lab", "01 - Tests", "", "No"],
      ["99 🗄️ Archive", "", "", "Yes"],
    ]);
    expect(p).toEqual([
      { name: "01 📋 Admin", include: true, children: [{ path: "01 - Contracts & SOWs", include: true }, { path: "02 - Billing", include: false }] },
      { name: "10 🧪 Lab", include: false, children: [{ path: "01 - Tests", include: false }] },
      { name: "99 🗄️ Archive", include: true, children: [] },
    ]);
  });
});
