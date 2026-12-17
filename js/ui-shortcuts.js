import { stateManager } from "./state.js";
import { icon } from "./icons.js";
import {
  SHORTCUT_COUNT,
  SHORTCUT_MAX_KEYS,
  HID_KEY_NAMES,
  MODIFIER_NAMES,
  MOUSE_BUTTON_MASKS,
} from "./protocol.js";
import {
  HID_KEY_MAP,
  keyByName,
  escapeHtml,
  renderMouseClickOptions,
} from "./ui-macros.js";

const MODIFIER_CODES = new Set([
  "ShiftLeft",
  "ShiftRight",
  "ControlLeft",
  "ControlRight",
  "AltLeft",
  "AltRight",
  "MetaLeft",
  "MetaRight",
]);

export class ShortcutsUI {
  constructor(containerId) {
    this.container = document.getElementById(containerId);
    this.activeSlot = 0;
    this.isRecording = false;
    this._keyListener = null;
    this.init();
  }

  init() {
    stateManager.subscribe((_state, _hasChanges, meta) => {
      if (meta?.source === "input") return;
      this.render();
    });
    this.render();
  }

  stopRecording() {
    if (this._keyListener) {
      window.removeEventListener("keydown", this._keyListener, true);
      this._keyListener = null;
    }
    this.isRecording = false;
  }

  render() {
    if (!this.container) return;

    const shortcuts = stateManager.current.shortcuts || [];
    const populatedCount = shortcuts.filter(
      (s) => s?.keys && s.keys.length > 0,
    ).length;
    const keys = this.currentKeys();
    const atLimit = keys.length >= SHORTCUT_MAX_KEYS;

    this.container.innerHTML = `
      <div class="grid-2col">
        <div class="card">
          <div class="card-header">
            <div class="card-title-group">
              <span class="card-title">
                ${icon("keyboard", 18)}
                Shortcut Slots (${populatedCount} / ${SHORTCUT_COUNT})
              </span>
              <span class="card-desc">On-board flash shortcut combinations</span>
            </div>
          </div>
          <div class="card-body scroll-list">
            ${Array.from({ length: SHORTCUT_COUNT }, (_, i) => {
              const sc = shortcuts[i];
              const slotKeys = (sc && sc.keys) || [];
              const summary =
                slotKeys.length > 0
                  ? slotKeys.map((k) => this.labelFor(k)).join(" + ")
                  : "Empty";
              return `
                <div class="button-item-card clickable ${this.activeSlot === i ? "active" : ""}" data-slot="${i}">
                  <div class="button-item-left">
                    <span class="button-item-index">${i + 1}</span>
                    <div class="button-item-details">
                      <span class="button-item-name">Shortcut #${i + 1}</span>
                      <span class="button-item-binding">${escapeHtml(summary)}</span>
                    </div>
                  </div>
                </div>
              `;
            }).join("")}
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div class="card-title-group">
              <span class="card-title">
                ${icon("penLine", 18)}
                Shortcut #${this.activeSlot + 1} Editor
              </span>
              <span class="card-desc">Up to ${SHORTCUT_MAX_KEYS} keys in sequence</span>
            </div>
            <button class="btn sm danger" id="clearShortcutBtn" ${keys.length === 0 ? "disabled" : ""}>Clear</button>
          </div>
          <div class="card-body">
            <div class="flex-between mt-md">
              <span class="setting-label">Keys (${keys.length} / ${SHORTCUT_MAX_KEYS})</span>
              <div class="flex-gap-xs">
                <button class="btn sm ${this.isRecording ? "danger" : "accent"}" id="recordShortcutKeyBtn" ${!this.isRecording && atLimit ? "disabled" : ""}>
                  ${this.isRecording ? "Press Key..." : `${icon("plus", 14)} Add Key`}
                </button>
                <select id="shortcutClickButtonSelect" title="Mouse button to add" class="select-sm" ${atLimit ? "disabled" : ""}>
                  ${renderMouseClickOptions()}
                </select>
                <button class="btn sm" id="addClickShortcutBtn" ${atLimit ? "disabled" : ""}>${icon("plus", 14)} Click</button>
              </div>
            </div>
            <div id="shortcutKeysList" class="step-list">
              ${
                keys.length > 0
                  ? keys
                      .map(
                        (key, idx) => `
                <div class="dpi-stage-row shortcut-step-row">
                  <span class="step-idx">${idx + 1}</span>
                  <span class="badge font-mono">${key.type === "mouse" ? "mouse" : key.type === "mod" ? "mod" : "key"}</span>
                  <span class="step-value">${escapeHtml(this.labelFor(key))}</span>
                  <button class="btn sm ghost icon-danger delete-shortcut-key-btn" data-index="${idx}" title="Remove Key">${icon("x", 12, "var(--danger)")}</button>
                </div>
              `,
                      )
                      .join("")
                  : `<p class="empty-hint">
                No keys configured. Click "+ Add Key" and type, or "+ Click" above.
              </p>`
              }
            </div>
            <p class="setting-help mt-md">
              Bind a shortcut via the Buttons tab using the Multimedia / Shortcut action.
            </p>
          </div>
        </div>
      </div>
    `;

    this.attachEvents();
  }

  currentKeys() {
    const sc = (stateManager.current.shortcuts || [])[this.activeSlot];
    return (sc && sc.keys) || [];
  }

  labelFor(key) {
    if (!key) return "";
    if (key.type === "mouse") {
      return (
        MOUSE_BUTTON_MASKS[key.hidCode] || `Click 0x${key.hidCode.toString(16)}`
      );
    }
    if (key.type === "mod") {
      return MODIFIER_NAMES[key.hidCode] || `Mod 0x${key.hidCode.toString(16)}`;
    }
    return HID_KEY_NAMES[key.hidCode] || `Key 0x${key.hidCode.toString(16)}`;
  }

  attachEvents() {
    this.container.querySelectorAll("[data-slot]").forEach((card) => {
      card.addEventListener("click", () => {
        this.activeSlot = parseInt(card.getAttribute("data-slot"), 10);
        this.stopRecording();
        this.render();
      });
    });

    const clearBtn = this.container.querySelector("#clearShortcutBtn");
    if (clearBtn) {
      clearBtn.addEventListener("click", () => {
        this.stopRecording();
        this.updateKeys([]);
      });
    }

    const recordBtn = this.container.querySelector("#recordShortcutKeyBtn");
    if (recordBtn) {
      recordBtn.addEventListener("click", () => this.startRecording());
    }

    const addClick = this.container.querySelector("#addClickShortcutBtn");
    const clickSelect = this.container.querySelector(
      "#shortcutClickButtonSelect",
    );
    if (addClick) {
      addClick.addEventListener("click", () => {
        const cur = this.currentKeys();
        if (cur.length >= SHORTCUT_MAX_KEYS) return;
        const hid = clickSelect ? parseInt(clickSelect.value, 10) : 1;
        this.updateKeys([
          ...cur,
          { type: "mouse", keyState: 1, hidCode: hid, delay: 0 },
        ]);
      });
    }

    this.container
      .querySelectorAll(".delete-shortcut-key-btn")
      .forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const idx = parseInt(btn.getAttribute("data-index"), 10);
          const keys = [...this.currentKeys()];
          keys.splice(idx, 1);
          this.updateKeys(keys);
        });
      });
  }

  updateKeys(keys) {
    stateManager.updateState((draft) => {
      if (!draft.shortcuts) draft.shortcuts = [];
      for (let i = 0; i <= this.activeSlot; i++) {
        if (!draft.shortcuts[i]) draft.shortcuts[i] = { keys: [] };
      }
      draft.shortcuts[this.activeSlot] = { keys };
    });
  }

  startRecording() {
    if (this.isRecording) return;
    if (this.currentKeys().length >= SHORTCUT_MAX_KEYS) return;

    this.isRecording = true;
    this.render();

    const listener = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const keyInfo = HID_KEY_MAP[e.code] ||
        keyByName(e.key) || { name: e.key.toUpperCase(), code: 0x04 };
      const type = MODIFIER_CODES.has(e.code) ? "mod" : "key";
      this.stopRecording();
      const cur = this.currentKeys();
      if (cur.length < SHORTCUT_MAX_KEYS) {
        this.updateKeys([
          ...cur,
          { type, keyState: 1, hidCode: keyInfo.code, delay: 0 },
        ]);
      } else {
        this.render();
      }
    };

    this._keyListener = listener;
    window.addEventListener("keydown", listener, { capture: true, once: true });
  }
}
