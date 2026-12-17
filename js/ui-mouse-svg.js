import { stateManager, formatBindingSummary } from "./state.js";
import { icon } from "./icons.js";

export class MouseSvgVisualizer {
  constructor(containerId, onSelectButton) {
    this.container = document.getElementById(containerId);
    this.onSelectButton = onSelectButton;
    this.activeButtonIndex = 0;
    this.currentView = "top";
  }

  render() {
    if (!this.container) return;

    const state = stateManager.current;
    const binds = state.keyBindings || [];

    const headerHtml = `
      <div class="svg-view-switcher">
        <div class="segment-group">
          <button class="segment-btn ${this.currentView === "top" ? "active" : ""}" id="viewTopBtn">
            ${icon("mouse", 14)}
            Top View (Keys 1-5)
          </button>
          <button class="segment-btn ${this.currentView === "bottom" ? "active" : ""}" id="viewBottomBtn">
            ${icon("scan", 14)}
            Underside View (Key 6)
          </button>
        </div>
      </div>
    `;

    let svgContent = "";

    if (this.currentView === "top") {
      svgContent = `
        <div class="mouse-svg-wrapper">
          <svg class="mouse-svg" viewBox="0 0 460 380" xmlns="http://www.w3.org/2000/svg">

            <rect class="mouse-base" x="140" y="30" width="180" height="320" rx="24" />

            <rect class="mouse-panel" x="148" y="160" width="164" height="182" rx="16" />

            <rect id="svg-btn-0" class="mouse-part mouse-button-part ${this.activeButtonIndex === 0 ? "active" : ""}"
              x="148" y="38" width="66" height="114" rx="16"
              data-btn="0" title="Button 1: Left Click" />

            <rect id="svg-btn-1" class="mouse-part mouse-button-part ${this.activeButtonIndex === 1 ? "active" : ""}"
              x="246" y="38" width="66" height="114" rx="16"
              data-btn="1" title="Button 2: Right Click" />

            <rect id="svg-btn-2" class="mouse-part mouse-button-part ${this.activeButtonIndex === 2 ? "active" : ""}"
              x="218" y="69" width="24" height="52" rx="8"
              data-btn="2" title="Button 3: Middle Click" />

            <line class="mouse-wheel-tread" x1="223" y1="76" x2="237" y2="76" />
            <line class="mouse-wheel-tread" x1="223" y1="114" x2="237" y2="114" />

            <rect id="svg-btn-4" class="mouse-part mouse-button-part ${this.activeButtonIndex === 4 ? "active" : ""}"
              x="126" y="130" width="12" height="42" rx="6"
              data-btn="4" title="Button 5: Side Forward" />

            <rect id="svg-btn-3" class="mouse-part mouse-button-part ${this.activeButtonIndex === 3 ? "active" : ""}"
              x="126" y="180" width="12" height="42" rx="6"
              data-btn="3" title="Button 4: Side Backward" />

            <g id="pin-0" class="callout-pin ${this.activeButtonIndex === 0 ? "active" : ""}" data-btn="0" transform="translate(181, 95)">
              <rect x="-10" y="-10" width="20" height="20" rx="10" class="pin-circle" />
              <text class="pin-text">1</text>
            </g>

            <g id="pin-1" class="callout-pin ${this.activeButtonIndex === 1 ? "active" : ""}" data-btn="1" transform="translate(279, 95)">
              <rect x="-10" y="-10" width="20" height="20" rx="10" class="pin-circle" />
              <text class="pin-text">2</text>
            </g>

            <g id="pin-2" class="callout-pin ${this.activeButtonIndex === 2 ? "active" : ""}" data-btn="2" transform="translate(230, 95)">
              <rect x="-10" y="-10" width="20" height="20" rx="10" class="pin-circle" />
              <text class="pin-text">3</text>
            </g>

            <g id="pin-4" class="callout-pin ${this.activeButtonIndex === 4 ? "active" : ""}" data-btn="4" transform="translate(110, 151)">
              <rect x="-10" y="-10" width="20" height="20" rx="10" class="pin-circle" />
              <text class="pin-text">5</text>
            </g>

            <g id="pin-3" class="callout-pin ${this.activeButtonIndex === 3 ? "active" : ""}" data-btn="3" transform="translate(110, 201)">
              <rect x="-10" y="-10" width="20" height="20" rx="10" class="pin-circle" />
              <text class="pin-text">4</text>
            </g>
          </svg>

          <div class="button-callouts-overlay">
            <div class="button-callout-card ${this.activeButtonIndex === 0 ? "active" : ""}" style="top: 20px; left: 10px;" data-btn="0">
              <span class="btn-pin-badge">1</span>
              <div class="btn-info">
                <span class="btn-name">Left Click</span>
                <span class="btn-bind">${formatBindingSummary(binds[0])}</span>
              </div>
            </div>

            <div class="button-callout-card ${this.activeButtonIndex === 1 ? "active" : ""}" style="top: 20px; right: 10px;" data-btn="1">
              <span class="btn-pin-badge">2</span>
              <div class="btn-info">
                <span class="btn-name">Right Click</span>
                <span class="btn-bind">${formatBindingSummary(binds[1])}</span>
              </div>
            </div>

            <div class="button-callout-card ${this.activeButtonIndex === 2 ? "active" : ""}" style="top: -10px; left: 50%; transform: translateX(-50%);" data-btn="2">
              <span class="btn-pin-badge">3</span>
              <div class="btn-info">
                <span class="btn-name">Middle Click</span>
                <span class="btn-bind">${formatBindingSummary(binds[2])}</span>
              </div>
            </div>

            <div class="button-callout-card ${this.activeButtonIndex === 4 ? "active" : ""}" style="top: 130px; left: -15px;" data-btn="4">
              <span class="btn-pin-badge">5</span>
              <div class="btn-info">
                <span class="btn-name">Side Forward</span>
                <span class="btn-bind">${formatBindingSummary(binds[4])}</span>
              </div>
            </div>

            <div class="button-callout-card ${this.activeButtonIndex === 3 ? "active" : ""}" style="top: 200px; left: -15px;" data-btn="3">
              <span class="btn-pin-badge">4</span>
              <div class="btn-info">
                <span class="btn-name">Side Backward</span>
                <span class="btn-bind">${formatBindingSummary(binds[3])}</span>
              </div>
            </div>

            <div class="button-callout-card ${this.activeButtonIndex === 5 ? "active" : ""}" style="top: 290px; right: 10px;" data-btn="5">
              <span class="btn-pin-badge">6</span>
              <div class="btn-info">
                <span class="btn-name">DPI Switch (Underside)</span>
                <span class="btn-bind">${formatBindingSummary(binds[5])}</span>
              </div>
            </div>
          </div>
        </div>
      `;
    } else {
      svgContent = `
        <div class="mouse-svg-wrapper">
          <svg class="mouse-svg" viewBox="0 0 460 380" xmlns="http://www.w3.org/2000/svg">

            <rect class="mouse-base" x="140" y="30" width="180" height="320" rx="24" />

            <rect class="mouse-skate" x="148" y="38" width="164" height="32" rx="16" />

            <rect class="mouse-skate" x="148" y="310" width="164" height="32" rx="16" />

            <rect class="mouse-recess" x="204" y="154" width="52" height="72" rx="16" />
            <rect class="mouse-sensor-lens" x="212" y="162" width="36" height="56" rx="8" />
            <circle class="mouse-sensor-aperture" cx="230" cy="190" r="6" />

            <rect id="svg-btn-5" class="mouse-part mouse-button-part ${this.activeButtonIndex === 5 ? "active" : ""}"
              x="164" y="166" width="26" height="48" rx="8"
              data-btn="5" title="Button 6: DPI Switch (Underside)" />

            <g id="pin-5" class="callout-pin ${this.activeButtonIndex === 5 ? "active" : ""}" data-btn="5" transform="translate(177, 190)">
              <rect x="-10" y="-10" width="20" height="20" rx="10" class="pin-circle" />
              <text class="pin-text">6</text>
            </g>

            <rect class="mouse-recess" x="270" y="166" width="26" height="48" rx="8" />
            <rect class="mouse-switch-thumb" x="274" y="190" width="18" height="20" rx="4" />
          </svg>

          <div class="button-callouts-overlay">
            <div class="button-callout-card ${this.activeButtonIndex === 5 ? "active" : ""}" style="top: 155px; left: 20px;" data-btn="5">
              <span class="btn-pin-badge">6</span>
              <div class="btn-info">
                <span class="btn-name">DPI Switch</span>
                <span class="btn-bind">${formatBindingSummary(binds[5])}</span>
              </div>
            </div>
          </div>
        </div>
      `;
    }

    this.container.innerHTML = headerHtml + svgContent;
    this.attachEvents();
  }

  attachEvents() {
    const viewTopBtn = this.container.querySelector("#viewTopBtn");
    const viewBottomBtn = this.container.querySelector("#viewBottomBtn");

    if (viewTopBtn) {
      viewTopBtn.addEventListener("click", () => {
        this.currentView = "top";
        stateManager.mouseView = "top";
        this.render();
      });
    }

    if (viewBottomBtn) {
      viewBottomBtn.addEventListener("click", () => {
        this.currentView = "bottom";
        stateManager.mouseView = "bottom";
        this.render();
      });
    }

    const clickableEls = this.container.querySelectorAll("[data-btn]");
    clickableEls.forEach((el) => {
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        const index = parseInt(el.getAttribute("data-btn"), 10);
        this.selectButton(index);
      });
    });
  }

  selectButton(index) {
    this.activeButtonIndex = index;
    stateManager.activeButtonIndex = index;

    if (index === 5 && this.currentView !== "bottom") {
      this.currentView = "bottom";
      stateManager.mouseView = "bottom";
      this.render();
      return;
    } else if (index < 5 && this.currentView !== "top") {
      this.currentView = "top";
      stateManager.mouseView = "top";
      this.render();
      return;
    }

    this.container
      .querySelectorAll(".mouse-part")
      .forEach((p) => p.classList.remove("active"));
    this.container
      .querySelectorAll(".callout-pin")
      .forEach((p) => p.classList.remove("active"));
    this.container
      .querySelectorAll(".button-callout-card")
      .forEach((p) => p.classList.remove("active"));

    const activeSvgPart = this.container.querySelector(`#svg-btn-${index}`);
    if (activeSvgPart) activeSvgPart.classList.add("active");

    const activePin = this.container.querySelector(`#pin-${index}`);
    if (activePin) activePin.classList.add("active");

    const activeCard = this.container.querySelector(
      `.button-callout-card[data-btn="${index}"]`,
    );
    if (activeCard) activeCard.classList.add("active");

    if (typeof this.onSelectButton === "function") {
      this.onSelectButton(index);
    }
  }
}
