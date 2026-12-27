const { describe, beforeEach, it } = require("node:test");
const assert = require("node:assert/strict");
const { getWrapGuides, getLeftPosition } = require("../helpers");

describe("Wrap Guide", () => {
  let editor,
    editorElement,
    wrapGuide = [];

  beforeEach(async () => {
    await lumine.packages.activatePackage("wrap-guide");
    lumine.config.set("wrap-guide.showWrapGuide", "always");

    editor = await lumine.workspace.open("sample.js");
    editorElement = editor.getElement();
    wrapGuide = editorElement.querySelector(".wrap-guide-container");

    globalThis.attachToDOM(lumine.views.getView(lumine.workspace));
  });

  describe("package activation", () => {
    it("routes activation to one guide without adding workspace listeners per editor", async (t) => {
      const { workspace } = lumine;
      const main = lumine.packages.getActivePackage("wrap-guide").mainModule;
      const subscribe = t.mock.method(workspace, "onDidChangeActiveTextEditor");
      const others = [];
      for (let i = 0; i < 4; i++) others.push(await workspace.open());
      assert.equal(subscribe.mock.callCount(), 0);
      const selected = t.mock.method(main.wrapGuides.get(editor), "scheduleGuideUpdate");
      const hidden = t.mock.method(main.wrapGuides.get(others[0]), "scheduleGuideUpdate");
      workspace.getActivePane().activateItem(editor);
      assert.equal(selected.mock.callCount(), 1);
      assert.equal(hidden.mock.callCount(), 0);
    });

    it("releases editor listener handles after repeated editor closure", async () => {
      const main = lumine.packages.getActivePackage("wrap-guide").mainModule;
      const initialSize = main.subscriptions.disposables.size;
      for (let index = 0; index < 8; index++) {
        const temporary = await lumine.workspace.open();
        assert.equal(main.wrapGuides.has(temporary), true);
        assert.equal(main.subscriptions.disposables.size, initialSize + 1);
        temporary.destroy();
        assert.equal(main.wrapGuides.has(temporary), false);
        assert.equal(main.subscriptions.disposables.size, initialSize);
      }
    });

    it("appends a wrap guide to all existing and new editors", async () => {
      assert.equal(lumine.workspace.getTextEditors().length, 1);
      assert.equal(getWrapGuides().length, 1);
      assert.ok(getLeftPosition(getWrapGuides()[0]) > 0);

      (
        await lumine.workspace.copyPaneItem(lumine.workspace.getActivePane().getActiveItem(), {
          sourcePane: lumine.workspace.getActivePane(),
          splitDirection: "right",
        })
      ).pane;
      assert.equal(lumine.workspace.getTextEditors().length, 2);
      assert.equal(getWrapGuides().length, 2);
      assert.ok(getLeftPosition(getWrapGuides()[0]) > 0);
      assert.ok(getLeftPosition(getWrapGuides()[1]) > 0);
    });

    it("positions the guide at the configured column", () => {
      const width = editor.getDefaultCharWidth() * wrapGuide.getDefaultColumn();
      assert.ok(width > 0);
      assert.ok(Math.abs(getLeftPosition(wrapGuide.firstChild) - width) < 1);
      assert.ok(wrapGuide.firstChild.offsetWidth !== 0 || wrapGuide.firstChild.offsetHeight !== 0);
    });
  });

  describe("package deactivation", () => {
    beforeEach(async () => {
      await lumine.packages.deactivatePackage("wrap-guide");
    });

    it("disposes of all wrap guides", () => {
      assert.equal(getWrapGuides().length, 0);
    });
  });
});
