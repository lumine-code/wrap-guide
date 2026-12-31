const { describe, beforeEach, it } = require("node:test");
const assert = require("node:assert/strict");
/*
 * decaffeinate suggestions:
 * DS101: Remove unnecessary use of Array.from
 * DS102: Remove unnecessary code created because of implicit returns
 * Full docs: https://github.com/decaffeinate/decaffeinate/blob/main/docs/suggestions.md
 */
const { getLeftPosition } = require("../helpers");

async function waitForCondition(condition, description) {
  const startTime = performance.now();

  while (true) {
    if (condition()) return;

    if (performance.now() - startTime > 4500) {
      throw new Error(`Timed out waiting for ${description}`);
    }

    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
}

describe("WrapGuideElement", function () {
  let [editor, editorElement, wrapGuide, workspaceElement] = [];

  describe("When always shown", function () {
    beforeEach(async () => {
      const languageText = await lumine.packages.activatePackage("language-text");
      await languageText.resourceLoadPromise;

      lumine.config.set("wrap-guide.showWrapGuide", "always");
      workspaceElement = lumine.views.getView(lumine.workspace);
      workspaceElement.style.height = "200px";
      workspaceElement.style.width = "1500px";

      globalThis.attachToDOM(workspaceElement);

      await lumine.packages.activatePackage("wrap-guide");

      await lumine.packages.activatePackage("language-javascript");

      await lumine.packages.activatePackage("language-coffee-script");

      await lumine.workspace.open("sample.js");

      editor = lumine.workspace.getActiveTextEditor();
      editorElement = editor.getElement();
      wrapGuide = editorElement.querySelector(".wrap-guide-container");
    });

    describe(".activate", function () {
      const getWrapGuides = function () {
        const wrapGuides = [];
        lumine.workspace.getTextEditors().forEach(function (editor) {
          const guides = editor.getElement().querySelectorAll(".wrap-guide");
          if (guides) {
            return wrapGuides.push(guides);
          }
        });
        return wrapGuides;
      };

      it("appends a wrap guide to all existing and new editors", async function () {
        assert.equal(lumine.workspace.getTextEditors().length, 1);

        assert.equal(getWrapGuides().length, 1);
        assert.ok(getLeftPosition(getWrapGuides()[0][0]) > 0);

        (
          await lumine.workspace.copyPaneItem(lumine.workspace.getActivePane().getActiveItem(), {
            sourcePane: lumine.workspace.getActivePane(),
            splitDirection: "right",
          })
        ).pane;
        assert.equal(lumine.workspace.getTextEditors().length, 2);
        assert.equal(getWrapGuides().length, 2);
        assert.ok(getLeftPosition(getWrapGuides()[0][0]) > 0);
        assert.ok(getLeftPosition(getWrapGuides()[1][0]) > 0);
      });

      it("positions the guide at the configured column", function () {
        const width = editor.getDefaultCharWidth() * wrapGuide.getDefaultColumn();
        assert.ok(width > 0);
        assert.ok(Math.abs(getLeftPosition(wrapGuide.firstChild) - width) < 1);
        assert.equal(getComputedStyle(wrapGuide.firstChild).transform, "none");
        assert.ok(wrapGuide.offsetWidth !== 0 || wrapGuide.offsetHeight !== 0);
      });
    });

    describe("when the font size changes", function () {
      it("updates the wrap guide position", async () => {
        const initial = getLeftPosition(wrapGuide.firstChild);
        assert.ok(initial > 0);
        const fontSize = lumine.config.get("editor.fontSize");
        lumine.config.set("editor.fontSize", fontSize + 10);

        await editorElement.getComponent().getNextUpdatePromise();

        assert.ok(getLeftPosition(wrapGuide.firstChild) > initial);
        assert.ok(
          wrapGuide.firstChild.offsetWidth !== 0 || wrapGuide.firstChild.offsetHeight !== 0,
        );
      });

      it("updates the wrap guide position for hidden editors when they become visible", async function () {
        const initial = getLeftPosition(wrapGuide.firstChild);
        assert.ok(initial > 0);

        await lumine.workspace.open();

        const fontSize = lumine.config.get("editor.fontSize");
        lumine.config.set("editor.fontSize", fontSize + 10);
        lumine.workspace.getActivePane().activatePreviousItem();

        await waitForCondition(
          () => getLeftPosition(wrapGuide.firstChild) > initial,
          "wrap guide position to update",
        );

        assert.ok(
          wrapGuide.firstChild.offsetWidth !== 0 || wrapGuide.firstChild.offsetHeight !== 0,
        );
      });

      it("defers hidden geometry until the first visible layout", async (t) => {
        const guide = lumine.packages
          .getActivePackage("wrap-guide")
          .mainModule.wrapGuides.get(editor);
        const line = wrapGuide.firstElementChild;
        const initial = line.style.left;
        await lumine.workspace.open();
        await conditionPromise(() => !editorElement.isVisible(), "hide the first editor");
        const position = t.mock.method(guide, "positionGuide");
        const next = t.mock.method(editorElement, "getNextUpdatePromise");
        guide.scheduleGuideUpdate();
        assert.equal(guide.guideFrame.pending, false);
        await editor.update({ preferredLineLength: 40 });
        lumine.config.set("editor.fontSize", lumine.config.get("editor.fontSize") + 4);
        assert.equal(next.mock.callCount(), 0);
        assert.equal(position.mock.callCount(), 0);
        assert.equal(line.style.left, initial);

        let revealed;
        const subscription = editorElement.onDidChangeVisibility((visible) => {
          if (visible) revealed = line.style.left;
        });
        t.after(() => subscription.dispose());
        lumine.workspace.getActivePane().activateItem(editor);
        await conditionPromise(() => revealed != null, "show the first editor");
        assert.ok(wrapGuide.firstElementChild === line, "reuse the guide across tab changes");
        const width = editorElement.getDefaultCharacterWidth();
        assert.ok(width > 0);
        assert.equal(revealed, `${Math.round(width * 40)}px`);
      });
    });

    describe("when the column config changes", () =>
      it("updates the wrap guide position", function () {
        const initial = getLeftPosition(wrapGuide.firstChild);
        assert.ok(initial > 0);
        const column = lumine.config.get("editor.preferredLineLength");
        lumine.config.set("editor.preferredLineLength", column + 10);
        assert.ok(getLeftPosition(wrapGuide.firstChild) > initial);
        assert.ok(wrapGuide.offsetWidth !== 0 || wrapGuide.offsetHeight !== 0);
      }));

    describe("when the editor has a preferred length override", () => {
      it("updates the guide from the model without writing configuration", async (t) => {
        const configured = lumine.config.get("editor.preferredLineLength", {
          scope: editor.getRootScopeDescriptor(),
        });
        const column = configured + 20;
        t.mock.method(lumine.config, "set");

        await editor.update({ preferredLineLength: column });

        assert.equal(wrapGuide.getDefaultColumn(), column);
        assert.equal(
          getLeftPosition(wrapGuide.firstChild),
          Math.round(editorElement.getDefaultCharacterWidth() * column),
        );
        assert.equal(lumine.config.set.mock.callCount(), 0);
        assert.equal(
          lumine.config.get("editor.preferredLineLength", {
            scope: editor.getRootScopeDescriptor(),
          }),
          configured,
        );
      });
    });

    describe("when the editor's scroll left changes", () =>
      it("updates the wrap guide position to a relative position on screen", async (t) => {
        editor.setSoftWrapped(false);
        editor.setText("a long line which causes the editor to scroll");
        editorElement.style.width = "100px";

        await conditionPromise(() => editorElement.component.getMaxScrollLeft() > 10);

        const initial = getLeftPosition(wrapGuide.firstChild);
        assert.ok(initial > 0);
        const guide = lumine.packages
          .getActivePackage("wrap-guide")
          .mainModule.wrapGuides.get(editor);
        const enabled = t.mock.method(guide, "isEnabled");
        editorElement.setScrollLeft(10);
        assert.equal(getLeftPosition(wrapGuide.firstChild), initial - 10);
        assert.equal(enabled.mock.callCount(), 0);
        assert.ok(
          wrapGuide.firstChild.offsetWidth !== 0 || wrapGuide.firstChild.offsetHeight !== 0,
        );
      }));

    describe("when the editor's grammar changes", function () {
      it("updates the wrap guide position", async function () {
        lumine.config.set("editor.preferredLineLength", 20, { scopeSelector: ".source.js" });
        lumine.config.set("editor.preferredLineLength", 80, { scopeSelector: ".text.plain" });
        await waitForCondition(() => editor.getPreferredLineLength() === 20, "JavaScript width");
        const initial = getLeftPosition(wrapGuide.firstChild);
        assert.ok(initial > 0);
        assert.ok(wrapGuide.offsetWidth !== 0 || wrapGuide.offsetHeight !== 0);

        editor.setGrammar(lumine.grammars.grammarForScopeName("text.plain"));
        await waitForCondition(() => editor.getPreferredLineLength() === 80, "plain text width");
        assert.ok(getLeftPosition(wrapGuide.firstChild) > initial);
        assert.equal(
          getLeftPosition(wrapGuide.firstChild),
          Math.round(editorElement.getDefaultCharacterWidth() * 80),
        );
        assert.ok(wrapGuide.offsetWidth !== 0 || wrapGuide.offsetHeight !== 0);
      });

      it("listens for preferredLineLength updates for the new grammar", async function () {
        lumine.config.set("editor.preferredLineLength", 60, { scopeSelector: ".source.coffee" });
        editor.setGrammar(lumine.grammars.grammarForScopeName("source.coffee"));
        await waitForCondition(() => editor.getPreferredLineLength() === 60, "CoffeeScript width");
        const initial = getLeftPosition(wrapGuide.firstChild);
        lumine.config.set("editor.preferredLineLength", 20, { scopeSelector: ".source.coffee" });
        await waitForCondition(
          () => editor.getPreferredLineLength() === 20,
          "updated CoffeeScript width",
        );
        assert.ok(getLeftPosition(wrapGuide.firstChild) < initial);
        assert.equal(
          getLeftPosition(wrapGuide.firstChild),
          Math.round(editorElement.getDefaultCharacterWidth() * 20),
        );
      });

      it("listens for wrap-guide.enabled updates for the new grammar", function () {
        editor.setGrammar(lumine.grammars.grammarForScopeName("source.coffee"));
        assert.ok(wrapGuide.offsetWidth !== 0 || wrapGuide.offsetHeight !== 0);
        lumine.config.set("wrap-guide.enabled", false, { scopeSelector: ".source.coffee" });
        assert.ok(!(wrapGuide.offsetWidth !== 0 || wrapGuide.offsetHeight !== 0));
      });
    });

    describe("scoped config", function () {
      it("::getDefaultColumn returns the scope-specific column value", function () {
        lumine.config.set("editor.preferredLineLength", 132, { scopeSelector: ".source.js" });

        assert.equal(wrapGuide.getDefaultColumn(), 132);
      });

      it("updates the guide when the scope-specific column changes", function () {
        const initial = getLeftPosition(wrapGuide.firstChild);
        const column = lumine.config.get("editor.preferredLineLength", {
          scope: editor.getRootScopeDescriptor(),
        });
        lumine.config.set("editor.preferredLineLength", column + 10, {
          scopeSelector: ".source.js",
        });
        assert.ok(getLeftPosition(wrapGuide.firstChild) > initial);
      });

      it("updates the guide when wrap-guide.enabled is set to false", function () {
        assert.ok(wrapGuide.offsetWidth !== 0 || wrapGuide.offsetHeight !== 0);

        lumine.config.set("wrap-guide.enabled", false, { scopeSelector: ".source.js" });

        assert.ok(!(wrapGuide.offsetWidth !== 0 || wrapGuide.offsetHeight !== 0));
      });
    });
  });

  describe("When following the soft wrap column", () => {
    beforeEach(async () => {
      lumine.config.set("wrap-guide.showWrapGuide", "atSoftWrapColumn");
      lumine.config.set("editor.softWrap", true);
      lumine.config.set("editor.softWrapMaxColumn", 80);
      workspaceElement = lumine.views.getView(lumine.workspace);
      workspaceElement.style.height = "200px";
      workspaceElement.style.width = "1500px";
      globalThis.attachToDOM(workspaceElement);

      await lumine.packages.activatePackage("language-javascript");
      await lumine.packages.activatePackage("language-coffee-script");
      await lumine.packages.activatePackage("wrap-guide");
      editor = await lumine.workspace.open("sample.js");
      editorElement = editor.getElement();
      wrapGuide = editorElement.querySelector(".wrap-guide-container");
      await conditionPromise(() => editorElement.getDefaultCharacterWidth() > 0);
    });

    function expectGuideAt(column) {
      assert.equal(wrapGuide.children.length, 1);
      assert.equal(
        getLeftPosition(wrapGuide.firstChild),
        Math.round(
          column * editorElement.getDefaultCharacterWidth() - editorElement.getScrollLeft(),
        ),
      );
      assert.ok(wrapGuide.offsetWidth !== 0 || wrapGuide.offsetHeight !== 0);
    }

    it("follows the model's wrap column independently of preferred line length", async () => {
      await editor.update({ softWrapMinColumn: 64, softWrapMaxColumn: 64 });

      assert.equal(lumine.config.get("editor.softWrapMaxColumn"), 80);
      expectGuideAt(64);
      lumine.config.set("editor.preferredLineLength", 100);
      expectGuideAt(64);
    });

    it("updates when minimum and maximum limits change without toggling wrapping", async () => {
      await editor.update({ softWrapMinColumn: 90, softWrapMaxColumn: 90 });
      expectGuideAt(90);

      await editor.update({ softWrapMinColumn: 90, softWrapMaxColumn: 60 });
      assert.equal(editor.isSoftWrapped(), true);
      expectGuideAt(60);
    });

    it("follows the viewport when it becomes narrower than the maximum", async () => {
      await conditionPromise(() => editor.getSoftWrapColumn() === 80);
      expectGuideAt(80);

      workspaceElement.style.width = "350px";
      await conditionPromise(() => editor.getSoftWrapColumn() < 80);
      expectGuideAt(editor.getSoftWrapColumn());
    });

    it("keeps an offscreen minimum-width boundary aligned during horizontal scrolling", async () => {
      workspaceElement.style.width = "350px";
      await editor.update({ softWrapMinColumn: 100, softWrapMaxColumn: 100 });
      editor.setText("A long line of words ".repeat(20));
      await conditionPromise(() => editorElement.component.getMaxScrollLeft() > 25);

      expectGuideAt(100);
      const initial = getLeftPosition(wrapGuide.firstChild);
      assert.ok(initial > editorElement.clientWidth);

      editorElement.setScrollLeft(25);
      assert.equal(getLeftPosition(wrapGuide.firstChild), initial - 25);
      expectGuideAt(100);
    });

    it("hides for a local wrap override even when the unwrapped safety boundary is finite", async () => {
      await editor.update({ unwrappedLineLengthLimit: 50 });
      editor.setSoftWrapped(false);
      assert.equal(lumine.config.get("editor.softWrap"), true);
      assert.equal(editor.getSoftWrapColumn(), 50);
      assert.equal(wrapGuide.children.length, 0);
      assert.ok(!(wrapGuide.offsetWidth !== 0 || wrapGuide.offsetHeight !== 0));

      editor.setSoftWrapped(true);
      expectGuideAt(editor.getSoftWrapColumn());
    });

    it("follows scoped limits when the grammar changes", async () => {
      lumine.config.set("editor.softWrapMaxColumn", 60, { scopeSelector: ".source.js" });
      lumine.config.set("editor.softWrapMaxColumn", 90, { scopeSelector: ".source.coffee" });
      await conditionPromise(() => editor.getSoftWrapColumn() === 60);
      expectGuideAt(60);

      editor.setGrammar(lumine.grammars.grammarForScopeName("source.coffee"));
      await conditionPromise(() => editor.getSoftWrapColumn() === 90);
      expectGuideAt(90);
    });

    it("returns to the editor's preferred line length when the display mode changes", async () => {
      await editor.update({ preferredLineLength: 120 });
      expectGuideAt(editor.getSoftWrapColumn());

      lumine.config.set("wrap-guide.showWrapGuide", "wrapping");
      expectGuideAt(120);
    });
  });

  describe("When only shown if wrapping", () => {
    beforeEach(async () => {
      lumine.config.set("wrap-guide.showWrapGuide", "wrapping");

      await lumine.packages.activatePackage("wrap-guide");

      await lumine.packages.activatePackage("language-javascript");

      await lumine.packages.activatePackage("language-coffee-script");

      await lumine.workspace.open("sample.txt");
      await lumine.workspace.open("sample.js");
    });

    describe("while the wrapping is active", () => {
      beforeEach(async () => {
        lumine.config.set("editor.softWrap", true);
        workspaceElement = lumine.views.getView(lumine.workspace);
        workspaceElement.style.height = "200px";
        workspaceElement.style.width = "1500px";

        globalThis.attachToDOM(workspaceElement);

        editor = lumine.workspace.getActiveTextEditor();
        editorElement = editor.getElement();
        wrapGuide = editorElement.querySelector(".wrap-guide-container");
      });

      it("should generate wrap-guides as usual until wrapping is deactivated", () => {
        assert.equal(lumine.workspace.getTextEditors().length, 2);
        function getWrapGuides() {
          const wrapGuides = [];
          lumine.workspace.getTextEditors().forEach((editor) => {
            const guides = editor.getElement().querySelectorAll(".wrap-guide");
            if (guides && guides.length > 0) {
              return wrapGuides.push(guides);
            }
          });
          return wrapGuides;
        }

        assert.equal(lumine.config.get("editor.softWrap"), true);
        assert.equal(getWrapGuides().length, 2);

        lumine.config.set("editor.softWrap", false, {
          scopeSelector: `.${editor.getGrammar().scopeName}`,
        });

        assert.deepEqual(
          [
            lumine.config.get("editor.softWrap"),
            lumine.config.get("editor.softWrap", { scope: editor.getRootScopeDescriptor() }),
          ],
          [true, false],
        );

        assert.equal(getWrapGuides().length, 1);
      });
    });

    describe("while the wrapping is inactive", () => {
      beforeEach(async () => {
        lumine.config.set("editor.softWrap", false);
        workspaceElement = lumine.views.getView(lumine.workspace);
        workspaceElement.style.height = "200px";
        workspaceElement.style.width = "1500px";

        globalThis.attachToDOM(workspaceElement);

        editor = lumine.workspace.getActiveTextEditor();
        editorElement = editor.getElement();
        wrapGuide = editorElement.querySelector(".wrap-guide-container");
      });

      it("should not generate wrap-guides until wrapping is reactivated", () => {
        assert.equal(lumine.workspace.getTextEditors().length, 2);
        function getWrapGuides() {
          const wrapGuides = [];
          lumine.workspace.getTextEditors().forEach((editor) => {
            const guides = editor.getElement().querySelectorAll(".wrap-guide");
            if (guides && guides.length > 0) {
              return wrapGuides.push(guides);
            }
          });
          return wrapGuides;
        }

        assert.equal(lumine.config.get("editor.softWrap"), false);
        assert.equal(getWrapGuides().length, 0);

        lumine.config.set("editor.softWrap", true, {
          scopeSelector: `.${editor.getGrammar().scopeName}`,
        });

        assert.deepEqual(
          [
            lumine.config.get("editor.softWrap"),
            lumine.config.get("editor.softWrap", { scope: editor.getRootScopeDescriptor() }),
          ],
          [false, true],
        );

        assert.equal(getWrapGuides().length, 1);
      });
    });
  });
});

function __range__(left, right, inclusive) {
  let range = [];
  let ascending = left < right;
  let end = !inclusive ? right : ascending ? right + 1 : right - 1;
  for (let i = left; ascending ? i < end : i > end; ascending ? i++ : i--) {
    range.push(i);
  }
  return range;
}
