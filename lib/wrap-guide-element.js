const { AnimationFrame, CompositeDisposable } = require("lumine");

module.exports = class WrapGuideElement {
  #_when = null;
  #_shouldShow = null;
  constructor(editor, editorElement, when) {
    this.editor = editor;
    this.editorElement = editorElement;
    this.guideFrame = new AnimationFrame();
    this.subscriptions = new CompositeDisposable(this.guideFrame);
    this.configSubscriptions = new CompositeDisposable();
    this.element = editorElement.ownerDocument.createElement("div");
    this.element.setAttribute("is", "wrap-guide");
    this.element.classList.add("wrap-guide-container");
    this.attachToLines();
    this.handleEvents();
    this.setWhen(when);

    this.element.updateGuide = async () => this.updateGuide();
    this.element.getDefaultColumn = this.getDefaultColumn.bind(this);
  }

  get shouldShow() {
    return this.#_shouldShow;
  }
  get when() {
    return this.#_when;
  }

  setWhen(when) {
    if (when == this.when) return;
    this.#_when = when;
    this.updateWhen();
  }

  updateWhen() {
    switch (this.when) {
      case "atSoftWrapColumn":
        this.#_shouldShow =
          this.editor.isSoftWrapped() && Number.isFinite(this.editor.getSoftWrapColumn());
        break;
      case "wrapping":
        this.#_shouldShow = this.editor.isSoftWrapped();
        break;
      default: // "always"
        this.#_shouldShow = true;
        break;
    }
    this.updateGuide();
  }

  attachToLines() {
    const scrollView = this.editorElement.querySelector(".scroll-view");
    return scrollView != null ? scrollView.appendChild(this.element) : undefined;
  }

  handleEvents() {
    const updateGuideCallback = () => this.updateGuide();

    this.handleConfigEvents();

    this.subscriptions.add(
      this.editor.onDidChangePreferredLineLength(updateGuideCallback),
      this.editor.onDidChangeSoftWrapped(() => {
        if (this.when === null) return;
        this.updateWhen();
      }),
      this.editor.onDidChangeSoftWrapColumn(() => {
        if (this.when === "atSoftWrapColumn") this.updateWhen();
      }),
    );

    this.subscriptions.add(
      lumine.config.onDidChange("editor.fontSize", async () => {
        // Wait for editor to finish updating before updating wrap guide
        if (this.subscriptions.disposed || !this.editorElement.isConnected) return;
        const document = this.editorElement.ownerDocument;
        await this.editorElement.getNextUpdatePromise();
        if (
          !this.subscriptions.disposed &&
          this.editorElement.isConnected &&
          this.editorElement.ownerDocument === document
        )
          updateGuideCallback();
      }),
    );

    this.subscriptions.add(this.editorElement.onDidChangeScrollLeft(updateGuideCallback));
    this.subscriptions.add(
      lumine.workspace.onDidChangeActiveTextEditor((activeEditor) => {
        if (activeEditor === this.editor) {
          this.scheduleGuideUpdate();
        }
      }),
    );
    this.subscriptions.add(
      this.editor.onDidChangeGrammar(() => {
        if (this.subscriptions.disposed) return;
        this.configSubscriptions.dispose();
        this.configSubscriptions = new CompositeDisposable();
        this.handleConfigEvents();
        this.updateWhen();
      }),
    );

    this.subscriptions.add(
      this.editorElement.onDidDetach(() => this.guideFrame.cancel()),
      this.editorElement.onDidAttach(() => {
        if (this.subscriptions.disposed) return;
        this.attachToLines();
        updateGuideCallback();
      }),
    );
  }

  scheduleGuideUpdate() {
    if (!this.editorElement.isConnected) return;
    this.guideFrame.schedule(this.editorElement.ownerDocument.defaultView, () => {
      if (!this.editor.isDestroyed()) this.updateGuide();
    });
  }

  handleConfigEvents() {
    return this.configSubscriptions.add(
      lumine.config.onDidChange(
        "wrap-guide.enabled",
        { scope: this.editor.getRootScopeDescriptor() },
        () => this.updateGuide(),
      ),
    );
  }

  getDefaultColumn() {
    return this.editor.getPreferredLineLength();
  }

  isEnabled() {
    let left;
    return (left = lumine.config.get("wrap-guide.enabled", {
      scope: this.editor.getRootScopeDescriptor(),
    })) != null
      ? left
      : true;
  }

  hide() {
    return (this.element.style.display = "none");
  }

  show() {
    return (this.element.style.display = "block");
  }

  updateGuide() {
    if (this.subscriptions.disposed) return;
    if (!this.isEnabled()) return this.hide();
    const column =
      this.when === "atSoftWrapColumn" ? this.editor.getSoftWrapColumn() : this.getDefaultColumn();
    if (!this.shouldShow || column < 0) {
      if (this.element.firstChild) this.element.replaceChildren();
      return this.hide();
    }
    this.positionGuide(column);
    return this.show();
  }

  destroy() {
    this.element.remove();
    this.subscriptions.dispose();
    return this.configSubscriptions.dispose();
  }

  positionGuide(column) {
    let columnWidth = this.editorElement.getDefaultCharacterWidth() * column;
    columnWidth -= this.editorElement.getScrollLeft();
    let guide = this.element.firstElementChild;
    if (!guide) {
      guide = this.element.ownerDocument.createElement("div");
      guide.classList.add("wrap-guide");
      this.element.appendChild(guide);
    }
    const left = `${Math.round(columnWidth)}px`;
    if (guide.style.left !== left) guide.style.left = left;
  }
};
