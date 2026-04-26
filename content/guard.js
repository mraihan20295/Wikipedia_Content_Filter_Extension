(async function initWikipediaGuard() {
  "use strict";

  const SCAN_TIMEOUT_MS = 8000;
  const OBSERVER_SCAN_DELAY_MS = 150;
  const { SURFACES, matchRules, normalizeText } = globalThis.WikiFilterRules;
  const { getRules } = globalThis.WikiFilterStorage;
  let imageObserver = null;
  let imageScanTimer = null;
  let mediaViewerObserver = null;
  let mediaViewerGuardTimer = null;

  injectStartupStyle();
  document.documentElement.classList.add("wiki-filter-hidden-root");
  const overlay = createOverlay("loading", "Scanning Wikipedia page", "Checking configured keyword rules before showing content.");
  appendWhenPossible(overlay);

  try {
    const rules = await getRules();
    await waitForScanTargets();

    const titleMatch = scanTitle(rules);
    if (titleMatch) {
      showBlock(titleMatch);
      return;
    }

    const infoboxMatch = scanInfobox(rules);
    if (infoboxMatch) {
      showBlock(infoboxMatch);
      return;
    }

    removeStartupOverlay();
    scanImages(rules);
    watchImageChanges(rules);
    guardMediaViewerNavigation();
  } catch (error) {
    showBlock({
      surface: "scanner",
      label: "Scanner error",
      error
    });
  }

  function createOverlay(type, title, message) {
    const root = document.createElement("div");
    root.className = type === "block" ? "wiki-filter-block" : "wiki-filter-loading";
    root.setAttribute("role", type === "block" ? "alertdialog" : "status");
    root.setAttribute("aria-live", "assertive");

    const panel = document.createElement("div");
    panel.className = "wiki-filter-panel";

    if (type !== "block") {
      const spinner = document.createElement("div");
      spinner.className = "wiki-filter-spinner";
      panel.append(spinner);
    }

    const heading = document.createElement("h2");
    heading.className = "wiki-filter-title";
    heading.textContent = title;

    const copy = document.createElement("p");
    copy.className = "wiki-filter-text";
    copy.textContent = message;

    panel.append(heading, copy);
    root.append(panel);
    return root;
  }

  function injectStartupStyle() {
    if (document.getElementById("wiki-filter-startup-style")) return;
    const style = document.createElement("style");
    style.id = "wiki-filter-startup-style";
    style.textContent = ".wiki-filter-hidden-root{overflow:hidden!important}.wiki-filter-hidden-root body{opacity:0!important}.wiki-filter-loading,.wiki-filter-block{visibility:visible!important}";
    appendWhenPossible(style);
  }

  function appendWhenPossible(node) {
    if (document.documentElement) document.documentElement.append(node);
  }

  function removeStartupOverlay() {
    overlay.remove();
    document.documentElement.classList.remove("wiki-filter-hidden-root");
  }

  function showBlock(match) {
    overlay.remove();
    const surface = match.surface === SURFACES.TITLE ? "page title" : match.surface === SURFACES.INFOBOX ? "infobox" : "scanner";
    const message = match.error
      ? "The page could not be scanned safely, so it remains blocked."
      : `This page is blocked because the ${surface} matched a configured rule.`;
    const block = createOverlay("block", "Wikipedia page blocked", message);
    if (!match.error) addBlockDetails(block, match, surface);
    appendWhenPossible(block);
  }

  function addBlockDetails(block, match, surface) {
    const panel = block.querySelector(".wiki-filter-panel");
    if (!panel) return;

    const details = document.createElement("dl");
    details.className = "wiki-filter-details";
    addDetail(details, "Matched in", surface);
    addDetail(details, "Rule", match.rule.label || match.rule.primary);
    addDetail(details, "Primary keyword", formatKeywordMatch(match.primary));
    if (match.secondary) addDetail(details, "Secondary keyword", formatKeywordMatch(match.secondary));
    if (match.preview) addDetail(details, "Matched text", match.preview);
    panel.append(details);
  }

  function addDetail(details, label, value) {
    const term = document.createElement("dt");
    term.textContent = label;
    const description = document.createElement("dd");
    description.textContent = value;
    details.append(term, description);
  }

  function formatKeywordMatch(match) {
    if (!match) return "-";
    return match.keyword === match.matched ? match.keyword : `${match.keyword} (matched "${match.matched}")`;
  }

  function waitForScanTargets() {
    return new Promise((resolve, reject) => {
      const started = Date.now();
      const check = () => {
        const hasTitle = Boolean(document.querySelector("h1#firstHeading, .mw-page-title-main, h1"));
        const domReady = document.readyState === "interactive" || document.readyState === "complete";
        if (hasTitle && domReady) {
          resolve();
          return;
        }
        if (Date.now() - started > SCAN_TIMEOUT_MS) {
          reject(new Error("Wikipedia scan timed out before title was available."));
          return;
        }
        window.requestAnimationFrame(check);
      };
      check();
    });
  }

  function scanTitle(rules) {
    const title = document.querySelector("h1#firstHeading, .mw-page-title-main, h1");
    return title ? matchRules(title.textContent, SURFACES.TITLE, rules) : null;
  }

  function scanInfobox(rules) {
    const infoboxes = document.querySelectorAll(".infobox, table.infobox, aside.infobox, .portable-infobox, table[style*='float:right'], .mw-parser-output > table.floatright");
    for (const infobox of infoboxes) {
      const match = matchRules(getVisibleText(infobox), SURFACES.INFOBOX, rules);
      if (match) return match;
    }
    return null;
  }

  function getVisibleText(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!normalizeText(node.nodeValue)) return NodeFilter.FILTER_REJECT;
        return isVisibleTextNode(node, root) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      }
    });
    const parts = [];
    while (walker.nextNode()) parts.push(walker.currentNode.nodeValue);
    return normalizeText(parts.join(" "));
  }

  function isVisibleTextNode(node, root) {
    let element = node.parentElement;
    while (element && element !== root.parentElement) {
      const tag = element.tagName;
      if (tag === "SCRIPT" || tag === "STYLE" || tag === "NOSCRIPT" || tag === "TEMPLATE") return false;
      if (element.hidden || element.getAttribute("aria-hidden") === "true") return false;
      const style = window.getComputedStyle(element);
      if (style.display === "none" || style.visibility === "hidden" || style.visibility === "collapse" || style.opacity === "0") return false;
      if (element === root) break;
      element = element.parentElement;
    }
    return true;
  }

  function scanImages(rules, root = document) {
    const captions = root.querySelectorAll("figure figcaption, .thumbcaption, .mw-file-description + figcaption");
    captions.forEach((caption) => {
      const text = normalizeText(caption.textContent);
      const match = matchRules(text, SURFACES.CAPTIONS, rules);
      if (!match) return;

      const container = caption.closest("figure, .thumb, .mw-default-size, .infobox-image, .mw-halign-left, .mw-halign-right, .mw-halign-center");
      const image = container ? container.querySelector("img") : null;
      if (image) maskImage(image, container, caption);
    });
  }

  function maskImage(image, container, caption) {
    if (image.dataset.wikiFilterMasked === "true") return;
    image.dataset.wikiFilterMasked = "true";
    image.classList.add("wiki-filter-blurred");

    const parent = image.parentElement;
    if (!parent) return;
    parent.classList.add("wiki-filter-image-wrap");
    blockImageLink(image);
    hideCaptionOpenControls(container, caption);
    if (container) container.classList.add("wiki-filter-masked-container");

    const mask = document.createElement("div");
    mask.className = "wiki-filter-image-mask";
    mask.addEventListener("pointerdown", stopMaskedImageEvent, true);
    mask.addEventListener("mousedown", stopMaskedImageEvent, true);
    mask.addEventListener("mouseup", stopMaskedImageEvent, true);
    mask.addEventListener("click", stopMaskedImageEvent, true);

    const label = document.createElement("span");
    label.textContent = "Image masked";
    mask.append(label);
    parent.append(mask);
  }

  function stopMaskedImageEvent(event) {
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
  }

  function blockImageLink(image) {
    const link = image.closest("a");
    if (!link || link.dataset.wikiFilterBlockedLink === "true") return;

    link.dataset.wikiFilterBlockedLink = "true";
    neutralizeLink(link);
    link.addEventListener("click", (event) => {
      if (image.dataset.wikiFilterMasked === "true") stopMaskedImageEvent(event);
    }, true);
    link.addEventListener("auxclick", (event) => {
      if (image.dataset.wikiFilterMasked === "true") stopMaskedImageEvent(event);
    }, true);
  }

  function hideCaptionOpenControls(container, caption) {
    const scopes = [container, caption].filter(Boolean);
    scopes.forEach((scope) => {
      scope.querySelectorAll("a.mw-file-description, a.image, .magnify a, a[href*='/wiki/File:'], a[href*='#/media/File:']").forEach((link) => {
        neutralizeLink(link);
        link.classList.add("wiki-filter-hidden-open-control");
        link.setAttribute("aria-hidden", "true");
        link.tabIndex = -1;
        link.addEventListener("click", stopMaskedImageEvent, true);
        link.addEventListener("pointerdown", stopMaskedImageEvent, true);
      });
    });
  }

  function neutralizeLink(link) {
    if (!link || link.dataset.wikiFilterNeutralized === "true") return;
    link.dataset.wikiFilterNeutralized = "true";
    if (link.hasAttribute("href")) {
      link.dataset.wikiFilterHref = link.getAttribute("href");
      link.removeAttribute("href");
    }
    link.removeAttribute("title");
    link.setAttribute("role", "presentation");
  }

  function watchImageChanges(rules) {
    if (imageObserver) imageObserver.disconnect();
    imageObserver = new MutationObserver((mutations) => {
      if (!mutations.some((mutation) => mutation.addedNodes.length)) return;
      window.clearTimeout(imageScanTimer);
      imageScanTimer = window.setTimeout(() => scanImages(rules), OBSERVER_SCAN_DELAY_MS);
    });
    imageObserver.observe(document.documentElement, {
      childList: true,
      subtree: true
    });
  }

  function guardMediaViewerNavigation() {
    disableMediaViewerNavigation();
    window.addEventListener("hashchange", scheduleMediaViewerNavigationGuard);
    window.addEventListener("keydown", (event) => {
      if (isMediaViewerOpen() && ["ArrowLeft", "ArrowRight", "PageUp", "PageDown"].includes(event.key)) {
        stopMaskedImageEvent(event);
      }
    }, true);

    if (mediaViewerObserver) mediaViewerObserver.disconnect();
    mediaViewerObserver = new MutationObserver((mutations) => {
      if (!mutations.some((mutation) => mutation.addedNodes.length)) return;
      scheduleMediaViewerNavigationGuard();
    });
    mediaViewerObserver.observe(document.documentElement, {
      childList: true,
      subtree: true
    });
  }

  function scheduleMediaViewerNavigationGuard() {
    window.clearTimeout(mediaViewerGuardTimer);
    mediaViewerGuardTimer = window.setTimeout(disableMediaViewerNavigation, OBSERVER_SCAN_DELAY_MS);
  }

  function isMediaViewerOpen() {
    return location.hash.startsWith("#/media/") || Boolean(document.querySelector(".mw-mmv-overlay, .mw-mmv-wrapper"));
  }

  function disableMediaViewerNavigation() {
    const selectors = [
      ".mw-mmv-next-image",
      ".mw-mmv-prev-image",
      ".mw-mmv-next",
      ".mw-mmv-prev",
      ".mw-mmv-next-button",
      ".mw-mmv-prev-button",
      ".mw-mmv-arrow",
      ".mw-mmv-control-next",
      ".mw-mmv-control-prev",
      "[aria-label='Next image']",
      "[aria-label='Previous image']",
      "[title='Next image']",
      "[title='Previous image']"
    ];

    document.querySelectorAll(selectors.join(",")).forEach((control) => {
      control.classList.add("wiki-filter-hidden-media-nav");
      control.setAttribute("aria-hidden", "true");
      control.tabIndex = -1;
      control.addEventListener("click", stopMaskedImageEvent, true);
      control.addEventListener("pointerdown", stopMaskedImageEvent, true);
    });
  }
})();
