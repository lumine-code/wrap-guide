const { isDeepStrictEqual } = require("node:util");
const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
describe("Wrap Guide preferred line length", () => {
  let editor, guide, scope, selector;

  beforeEach(async () => {
    lumine.config.set("wrap-guide.showWrapGuide", "always");
    lumine.config.set("editor.preferredLineLength", 80);
    const pack = await lumine.packages.activatePackage("wrap-guide");
    editor = await lumine.workspace.open();
    scope = editor.getRootScopeDescriptor();
    selector = `.${editor.getGrammar().scopeName}`;
    globalThis.attachToDOM(lumine.workspace.getElement());
    guide = pack.mainModule.wrapGuides.get(editor);
    assert.notEqual(guide, undefined);
  });

  afterEach(async () => {
    editor?.destroy();
    await lumine.packages.deactivatePackage("wrap-guide");
  });

  function expectGuideAt(column) {
    assert.equal(guide.element.querySelectorAll(".wrap-guide").length, 1);
    assert.equal(
      guide.element.firstElementChild.style.left,
      `${Math.round(editor.getElement().getDefaultCharacterWidth() * column)}px`,
    );
  }

  it("draws a single guide at the core preferred line length", () => {
    const line = guide.element.firstElementChild;
    expectGuideAt(80);
    lumine.config.set("editor.preferredLineLength", 100);
    expectGuideAt(100);
    assert.equal(guide.element.firstElementChild, line);
  });

  it("coalesces activation updates and ignores a copied frame after teardown", (t) => {
    guide.guideFrame.cancel();
    const owner = editor.getElement().ownerDocument.defaultView;
    const callbacks = [];
    const request = t.mock.method(owner, "requestAnimationFrame", (callback) =>
      callbacks.push(callback),
    );
    const cancel = t.mock.method(owner, "cancelAnimationFrame", () => {});
    const update = t.mock.method(guide, "updateGuide");
    try {
      guide.scheduleGuideUpdate();
      guide.scheduleGuideUpdate();
      assert.equal(callbacks.length, 1);
      callbacks[0](1);
      assert.equal(update.mock.callCount(), 1);

      guide.scheduleGuideUpdate();
      guide.destroy();
      assert.ok(cancel.mock.calls.some((call) => isDeepStrictEqual(call.arguments, [2])));
      callbacks[1](2);
      assert.equal(update.mock.callCount(), 1);
    } finally {
      request.mock.restore();
      cancel.mock.restore();
    }
  });

  it("ignores obsolete saved package column settings", () => {
    lumine.config.set("wrap-guide.columns", [20, 40]);
    lumine.config.set("wrap-guide.columns", [60, 120], { scopeSelector: selector });
    expectGuideAt(80);

    lumine.config.set("editor.preferredLineLength", 90);
    expectGuideAt(90);
  });

  it("keeps inheriting successive global changes without creating scoped overrides", () => {
    lumine.config.set("editor.preferredLineLength", 100);
    lumine.config.set("editor.preferredLineLength", 90);

    assert.equal(editor.getPreferredLineLength(), 90);
    expectGuideAt(90);
    assert.equal(
      lumine.config
        .getAll("editor.preferredLineLength", { scope })
        .every((source) => source.scopeSelector === "*"),
      true,
    );
  });

  it("restores the global width when a core language override is removed", () => {
    lumine.config.set("editor.preferredLineLength", 70, { scopeSelector: selector });
    expectGuideAt(70);

    lumine.config.unset("editor.preferredLineLength", { scopeSelector: selector });
    expectGuideAt(80);
  });

  it("does not write configuration in response to a core width change", (t) => {
    t.mock.method(lumine.config, "set");

    lumine.config.set("editor.preferredLineLength", 90);

    expectGuideAt(90);
    assert.deepEqual(
      lumine.config.set.mock.calls.map((call) => call.arguments),
      [["editor.preferredLineLength", 90]],
    );
  });

  it("releases the model width subscription when the package deactivates", async (t) => {
    t.mock.method(guide, "updateGuide");
    await lumine.packages.deactivatePackage("wrap-guide");

    await editor.update({ preferredLineLength: 100 });

    assert.equal(guide.element.isConnected, false);
    assert.equal(guide.updateGuide.mock.callCount(), 0);
  });
});
