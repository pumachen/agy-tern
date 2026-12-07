(function () {
  document.documentElement.classList.add("js-ready");

  const COMMANDS = {
    unix: "curl -fsSL https://agy-tern.oktaavsm.xyz/install.sh | bash",
    windows: "irm https://agy-tern.oktaavsm.xyz/install.ps1 | iex",
    update: "agy-tern update",
  };

  const SHOTS = {
    conversation: {
      src: "assets/preview-conversation.png",
      alt: "agy-tern conversation transcript with clickable tasks, inline diffs, and centered rounded composer",
      caption: "Live ACP conversation with clickable task tracking and inline diffs.",
    },
    ready: {
      src: "assets/preview-ready.png",
      alt: "Centered startup composer and clickable usage control bar in Tern",
      caption: "Centered startup composer with model, effort, mode, and quota controls.",
    },
    followup: {
      src: "assets/preview-followup-modal.png",
      alt: "Interactive ACP follow-up question modal rendered over Tern surface",
      caption: "Schema-validated ACP follow-up modals and explicit server-ID permissions.",
    },
  };

  const PROTOCOL_DATA = {
    tern: {
      title: "Tern Terminal (Host Surface)",
      desc: "Draws native frames, split diffs, modals, and keyboard-focusable controls directly on macOS, Linux, Web, Mobile, and native Windows 11.",
      transport: "APC sequences on POSIX; ConPTY OSC 877 frames on Windows 11",
      boundary: "Receives declarative Tern layout ops; never reads Antigravity OAuth tokens.",
      payload: `{
  "protocol": "tsp/v1",
  "target": "desktop | web | mobile",
  "events": ["SetSlot", "ShowModal", "SetDock"],
  "terminal": "windows-conpty-osc877"
}`,
    },
    agytern: {
      title: "agy-tern (Native Presentation Layer)",
      desc: "Translates ACP session updates into Tern native widgets while tracking responsive viewport geometry and composer dock glide locally.",
      transport: "Bidirectional Tern Surface Protocol <-> stdio ACP v1 JSON-RPC",
      boundary: "Zero token persistence; only advertises implemented ACP client capabilities.",
      payload: `{
  "surface": "agy-tern",
  "dock": { "role": "agy.dock.lift", "springMs": 560 },
  "acpCapabilities": ["fs", "terminal", "elicitation"],
  "storedCredentials": false
}`,
    },
    agy: {
      title: "agy acp --sandbox (Official CLI Subprocess)",
      desc: "Owns model orchestration, Google API calls, sandboxing, file edits, shell commands, and server-issued tool permission IDs.",
      transport: "Local stdio ACP v1 JSON-RPC stream spawned cleanly with exit handoff",
      boundary: "All credentials, allow/deny rules, and sandbox enforcement stay inside agy.",
      payload: `{
  "jsonrpc": "2.0",
  "method": "session/request_permission",
  "params": {
    "options": [
      { "optionId": "allow_once", "kind": "allow" },
      { "optionId": "reject_once", "kind": "reject" }
    ]
  }
}`,
    },
    bridge: {
      title: "agy-tern-bridge (Optional Luau Companion)",
      desc: "Extends Tern workspaces with Mission Control live task blocks, CLI lenses, Carly integration, and synchronized Ctrl+A shortcuts.",
      transport: "Tern Plugin SDK (window.luau + host.luau) installed cleanly per user profile",
      boundary: "Isolated plugin files under Tern config directory; automatic refresh on update.",
      payload: `{
  "plugin": "agy-tern-bridge",
  "files": ["plugin.toml", "window.luau", "host.luau"],
  "keybinds": { "ctrl+a": "agy-tern-bridge.ctrl-a" },
  "optional": true
}`,
    },
  };

  const OS_PROFILES = {
    linux: {
      cmd: COMMANDS.unix,
      transport: "Tern APC Sequence",
      deps: "Checks PATH & ~/.bun/bin; auto-installs Bun >= 1.2.22, unzip, and wl-clipboard / xclip",
      clip: "Wayland wl-paste / X11 xclip image paste via Ctrl+V or Alt+V",
      exit: "Drops cleanly to interactive $SHELL on Ctrl+C or Quit",
    },
    macos: {
      cmd: COMMANDS.unix,
      transport: "Tern APC Sequence",
      deps: "Checks PATH & ~/.bun/bin; auto-installs Bun >= 1.2.22 via official bun.sh/install",
      clip: "Built-in osascript / pbcopy clipboard attachment with zero extra dependencies",
      exit: "Drops cleanly to interactive $SHELL on Ctrl+C or Quit",
    },
    windows: {
      cmd: COMMANDS.windows,
      transport: "ConPTY OSC 877 (Native, no WSL)",
      deps: "Checks PATH & %USERPROFILE%\\.bun\\bin\\bun.exe; installs Bun >= 1.2.22 and writes agy-tern.cmd",
      clip: "PowerShell System.Windows.Forms clipboard + Windows .cmd argument quoting",
      exit: "Hands pane to pwsh.exe, powershell.exe, or cmd.exe cleanly on Ctrl+C or Quit",
    },
  };

  function detectClientOs() {
    const hint =
      (navigator.userAgentData && navigator.userAgentData.platform) ||
      navigator.platform ||
      "";
    const ua = navigator.userAgent || "";
    const combined = `${hint} ${ua}`.toLowerCase();

    if (combined.includes("win")) {
      return { rail: "windows", detail: "windows", label: "Windows 11" };
    }
    if (combined.includes("mac") || combined.includes("darwin")) {
      return { rail: "unix", detail: "macos", label: "macOS" };
    }
    if (combined.includes("linux") || combined.includes("x11")) {
      return { rail: "unix", detail: "linux", label: "Linux" };
    }
    return { rail: "unix", detail: "linux", label: "macOS / Linux" };
  }

  // 1. Hero Command Rail
  const railTabs = Array.from(document.querySelectorAll('.rail-tab[role="tab"]'));
  const commandPanel = document.getElementById("panel-command");
  const commandEl = document.getElementById("install-command");
  const detectedEl = document.querySelector("[data-detected-os]");
  const copyBtn = document.getElementById("copy-command");
  const copyLabel = document.getElementById("copy-label");
  const copyStatus = document.getElementById("copy-status");

  let activeRail = "unix";
  let copyTimer = null;

  function setRailTab(target, moveFocus) {
    if (!Object.prototype.hasOwnProperty.call(COMMANDS, target)) return;
    activeRail = target;
    for (const tab of railTabs) {
      const selected = tab.dataset.target === target;
      tab.setAttribute("aria-selected", selected ? "true" : "false");
      tab.tabIndex = selected ? 0 : -1;
      if (selected && commandPanel) {
        commandPanel.setAttribute("aria-labelledby", tab.id);
      }
      if (selected && moveFocus) tab.focus();
    }
    if (commandEl) commandEl.textContent = COMMANDS[target];
    if (copyBtn) copyBtn.dataset.copied = "false";
    if (copyLabel) copyLabel.textContent = "Copy";
  }

  const detected = detectClientOs();
  if (detectedEl) detectedEl.textContent = `Detected ${detected.label}`;
  setRailTab(detected.rail, false);

  for (const tab of railTabs) {
    tab.addEventListener("click", function () {
      setRailTab(tab.dataset.target, false);
    });
    tab.addEventListener("keydown", function (event) {
      const idx = railTabs.indexOf(tab);
      if (idx === -1) return;
      let next = null;
      if (event.key === "ArrowRight") next = (idx + 1) % railTabs.length;
      else if (event.key === "ArrowLeft") next = (idx - 1 + railTabs.length) % railTabs.length;
      else if (event.key === "Home") next = 0;
      else if (event.key === "End") next = railTabs.length - 1;
      if (next !== null) {
        event.preventDefault();
        setRailTab(railTabs[next].dataset.target, true);
      }
    });
  }

  async function writeClipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (err) {}
    }
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch (err) {
      ok = false;
    }
    document.body.removeChild(area);
    return ok;
  }

  if (copyBtn) {
    copyBtn.addEventListener("click", async function () {
      const text = COMMANDS[activeRail] || "";
      if (!text) return;
      const ok = await writeClipboard(text);
      copyBtn.dataset.copied = ok ? "true" : "false";
      if (copyLabel) copyLabel.textContent = ok ? "Copied" : "Copy failed";
      if (copyStatus) {
        copyStatus.textContent = ok ? `Copied command: ${text}` : "Copy failed.";
      }
      if (copyTimer) window.clearTimeout(copyTimer);
      copyTimer = window.setTimeout(function () {
        copyBtn.dataset.copied = "false";
        if (copyLabel) copyLabel.textContent = "Copy";
      }, 2000);
    });
  }

  // 2. Theme Toggle (Default: Deep Obsidian Dark)
  const themeToggle = document.getElementById("theme-toggle");
  const themeLabel = document.getElementById("theme-label");

  function resolvedTheme() {
    return document.documentElement.dataset.theme === "light" ? "light" : "dark";
  }

  function syncThemeButton() {
    if (!themeToggle) return;
    const active = resolvedTheme();
    const next = active === "dark" ? "light" : "dark";
    themeToggle.setAttribute("aria-pressed", active === "dark" ? "true" : "false");
    themeToggle.setAttribute("aria-label", `Switch to ${next} theme`);
    if (themeLabel) themeLabel.textContent = active === "dark" ? "Dark" : "Light";
  }

  syncThemeButton();

  // 3. Antigravity Magnetic Particle Field + Specular Glass Spotlight & Kinetic Letters
  const canvas = document.getElementById("ambient-canvas");
  const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const finePointerQuery = window.matchMedia("(hover: hover) and (pointer: fine)");
  const spotlightEls = Array.from(document.querySelectorAll("[data-spotlight]"));
  let spotlightRaf = 0;
  let pendingPointerX = 0;
  let pendingPointerY = 0;

  function flushSpotlights() {
    spotlightRaf = 0;
    if (!finePointerQuery.matches || reducedMotionQuery.matches) return;
    for (const el of spotlightEls) {
      const rect = el.getBoundingClientRect();
      if (
        pendingPointerX >= rect.left - 120 &&
        pendingPointerX <= rect.right + 120 &&
        pendingPointerY >= rect.top - 120 &&
        pendingPointerY <= rect.bottom + 120
      ) {
        el.style.setProperty("--mx", `${Math.round(pendingPointerX - rect.left)}px`);
        el.style.setProperty("--my", `${Math.round(pendingPointerY - rect.top)}px`);
      }
    }
  }

  function updateSpotlights(clientX, clientY) {
    if (!finePointerQuery.matches || reducedMotionQuery.matches) return;
    pendingPointerX = clientX;
    pendingPointerY = clientY;
    if (!spotlightRaf) {
      spotlightRaf = window.requestAnimationFrame(flushSpotlights);
    }
  }

  function hydrateKineticWave(el) {
    if (!el || !finePointerQuery.matches || reducedMotionQuery.matches) return;
    const text = (el.dataset.rawText || el.textContent || "").trim();
    if (!text) return;
    el.dataset.rawText = text;
    if (!el.closest("[aria-hidden='true']")) {
      el.setAttribute("aria-label", text);
    }

    const wrap = document.createElement("span");
    wrap.className = "k-wrap";
    wrap.setAttribute("aria-hidden", "true");

    const chars = [];
    const tokens = text.split(/(\s+)/);
    for (const part of tokens) {
      if (!part) continue;
      if (/^\s+$/.test(part)) {
        wrap.appendChild(document.createTextNode(" "));
        continue;
      }
      const wordSpan = document.createElement("span");
      wordSpan.className = "k-word";
      for (const ch of Array.from(part)) {
        const chSpan = document.createElement("span");
        chSpan.className = "k-char";
        chSpan.textContent = ch;
        chSpan.dataset.kIdx = String(chars.length);
        chars.push(chSpan);
        wordSpan.appendChild(chSpan);
      }
      wrap.appendChild(wordSpan);
    }

    el.textContent = "";
    el.appendChild(wrap);

    if (el.dataset.kineticBound === "true") return;
    el.dataset.kineticBound = "true";

    function clearWave() {
      const list = el.querySelectorAll(".k-char");
      for (const node of list) {
        delete node.dataset.wave;
      }
    }

    el.addEventListener("pointerover", function (ev) {
      if (!finePointerQuery.matches || reducedMotionQuery.matches) return;
      const target = ev.target && ev.target.closest ? ev.target.closest(".k-char") : null;
      if (!target) return;
      const idx = Number(target.dataset.kIdx);
      if (!Number.isInteger(idx)) return;
      const list = el.querySelectorAll(".k-char");
      for (const node of list) {
        const dist = Math.abs(Number(node.dataset.kIdx) - idx);
        if (dist <= 2) {
          node.dataset.wave = String(dist);
        } else {
          delete node.dataset.wave;
        }
      }
    });
    el.addEventListener("pointerleave", clearWave);
  }

  function hydrateKineticRoll(el) {
    if (!el || !finePointerQuery.matches || reducedMotionQuery.matches) return;
    const target =
      el.firstElementChild &&
      el.children.length === 1 &&
      el.firstElementChild.tagName === "SPAN"
        ? el.firstElementChild
        : el;
    const text = (target.textContent || "").trim();
    if (!text) return;
    if (!el.getAttribute("aria-label")) {
      el.setAttribute("aria-label", text);
    }

    const roll = document.createElement("span");
    roll.className = "k-roll";
    roll.setAttribute("aria-hidden", "true");

    let ci = 0;
    for (const ch of Array.from(text)) {
      if (ch === " ") {
        const sp = document.createElement("span");
        sp.className = "k-space";
        sp.textContent = "\u00A0";
        roll.appendChild(sp);
        continue;
      }
      const slot = document.createElement("span");
      slot.className = "k-slot";
      slot.style.setProperty("--ci", String(ci));
      const top = document.createElement("span");
      top.className = "k-top";
      top.textContent = ch;
      const bot = document.createElement("span");
      bot.className = "k-bot";
      bot.textContent = ch;
      slot.appendChild(top);
      slot.appendChild(bot);
      roll.appendChild(slot);
      ci += 1;
    }

    target.textContent = "";
    target.appendChild(roll);
  }

  function hydrateKineticSpin(el) {
    if (!el || !finePointerQuery.matches || reducedMotionQuery.matches) return;
    const text = (el.textContent || "").trim();
    if (!text) return;
    el.setAttribute("aria-label", text);
    const wrap = document.createElement("span");
    wrap.className = "k-wrap";
    wrap.setAttribute("aria-hidden", "true");
    Array.from(text).forEach(function (ch, idx) {
      const span = document.createElement("span");
      span.className = "k-spin-char";
      span.textContent = ch;
      span.style.setProperty("--ci", String(idx));
      wrap.appendChild(span);
    });
    el.textContent = "";
    el.appendChild(wrap);
  }

  for (const el of document.querySelectorAll('[data-kinetic="wave"]')) {
    hydrateKineticWave(el);
  }
  for (const el of document.querySelectorAll('[data-kinetic="roll"]')) {
    hydrateKineticRoll(el);
  }
  for (const el of document.querySelectorAll('[data-kinetic="spin"]')) {
    hydrateKineticSpin(el);
  }

  window.addEventListener(
    "pointermove",
    function (ev) {
      updateSpotlights(ev.clientX, ev.clientY);
    },
    { passive: true }
  );

  if (canvas && canvas.getContext) {
    const ctx = canvas.getContext("2d");

    function readVisualTokens() {
      const cs = getComputedStyle(document.documentElement);
      return {
        palette: [
          cs.getPropertyValue("--particle-1").trim() || "currentColor",
          cs.getPropertyValue("--particle-2").trim() || "currentColor",
          cs.getPropertyValue("--particle-3").trim() || "currentColor",
          cs.getPropertyValue("--particle-4").trim() || "currentColor",
          cs.getPropertyValue("--particle-5").trim() || "currentColor",
        ],
        aura: cs.getPropertyValue("--cursor-aura").trim() || "transparent",
        silk: cs.getPropertyValue("--silk-stroke").trim() || "transparent",
      };
    }

    let tokens = readVisualTokens();
    let vw = 0;
    let vh = 0;
    let targetX = -9999;
    let targetY = -9999;
    let smoothX = 0;
    let smoothY = 0;
    let hasMoved = false;
    let pointerActive = false;
    let pointerSpeed = 0;
    let rafId = 0;

    function seeded(i, salt) {
      const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
      return x - Math.floor(x);
    }

    const dashes = Array.from({ length: 210 }, function (_, i) {
      return {
        angle: (i / 210) * Math.PI * 2 + seeded(i, 1) * 0.16,
        ring: 0.28 + seeded(i, 2) * 0.62,
        omega: (seeded(i, 3) > 0.5 ? 1 : -1) * (0.00014 + seeded(i, 4) * 0.00024),
        len: 4 + seeded(i, 5) * 9,
        alpha: 0.18 + seeded(i, 6) * 0.36,
        slot: i % 5,
        ox: 0,
        oy: 0,
        vx: 0,
        vy: 0,
      };
    });

    function resizeCanvas() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      vw = window.innerWidth;
      vh = window.innerHeight;
      canvas.width = Math.max(1, Math.floor(vw * dpr));
      canvas.height = Math.max(1, Math.floor(vh * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!hasMoved) {
        smoothX = vw * 0.5;
        smoothY = vh * 0.36;
      }
    }

    function drawFrame(now, animate) {
      ctx.clearRect(0, 0, vw, vh);
      const t = now || 0;

      if (pointerActive) {
        const dxp = targetX - smoothX;
        const dyp = targetY - smoothY;
        smoothX += dxp * 0.14;
        smoothY += dyp * 0.14;
        pointerSpeed = Math.min(1, Math.hypot(dxp, dyp) / 60);
      } else {
        pointerSpeed *= 0.92;
      }

      if (tokens.silk !== "transparent") {
        ctx.save();
        ctx.strokeStyle = tokens.silk;
        ctx.lineWidth = 1.4;
        const drift = animate ? t * 0.00028 : 0;
        for (let w = 0; w < 7; w += 1) {
          const baseY = vh * (0.12 + w * 0.13);
          const amp = 26 + (w % 3) * 14;
          const phase = drift + w * 0.85;
          ctx.beginPath();
          for (let x = -40; x <= vw + 40; x += 48) {
            const y =
              baseY +
              Math.sin(x * 0.0032 + phase) * amp +
              Math.cos(x * 0.0017 - phase * 0.6) * (amp * 0.45);
            if (x === -40) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
        ctx.restore();
      }

      if (pointerActive && animate && tokens.aura !== "transparent") {
        const grad = ctx.createRadialGradient(smoothX, smoothY, 0, smoothX, smoothY, 300);
        grad.addColorStop(0, tokens.aura);
        grad.addColorStop(1, "transparent");
        ctx.fillStyle = grad;
        ctx.fillRect(smoothX - 300, smoothY - 300, 600, 600);
      }

      const cx = vw * 0.5 + (smoothX - vw * 0.5) * 0.035;
      const cy = vh * 0.42 + (smoothY - vh * 0.5) * 0.025;
      const maxSpan = Math.max(vw, vh) * 0.66;
      const influenceRadius = 220;

      ctx.lineCap = "round";
      for (let i = 0; i < dashes.length; i += 1) {
        const p = dashes[i];
        const a = p.angle + (animate ? t * p.omega : 0);
        const dist = p.ring * maxSpan;
        const baseX = cx + Math.cos(a) * dist;
        const baseY = cy + Math.sin(a) * dist * 0.86;

        let boostAlpha = 0;
        if (animate && pointerActive) {
          const rx = baseX + p.ox - smoothX;
          const ry = baseY + p.oy - smoothY;
          const d = Math.hypot(rx, ry);
          if (d > 1 && d < influenceRadius) {
            const falloff = 1 - d / influenceRadius;
            const repulse = falloff * falloff * (1.8 + pointerSpeed * 2.4);
            const swirl = falloff * 1.15;
            p.vx += (rx / d) * repulse + (-ry / d) * swirl;
            p.vy += (ry / d) * repulse + (rx / d) * swirl;
            boostAlpha = falloff * 0.35;
          }
        }

        if (animate) {
          p.vx += -p.ox * 0.045;
          p.vy += -p.oy * 0.045;
          p.vx *= 0.85;
          p.vy *= 0.85;
          p.ox += p.vx;
          p.oy += p.vy;
        }

        const x = baseX + p.ox;
        const y = baseY + p.oy;
        if (x < -30 || x > vw + 30 || y < -30 || y > vh + 30) continue;

        const speed = animate ? Math.hypot(p.vx, p.vy) : 0;
        const heading = speed > 0.35 ? Math.atan2(p.vy, p.vx) : a + Math.PI / 2;
        const halfLen = (p.len + Math.min(8, speed * 1.4)) * 0.5;
        const dx = Math.cos(heading) * halfLen;
        const dy = Math.sin(heading) * halfLen;

        ctx.globalAlpha = Math.min(0.84, p.alpha + boostAlpha);
        ctx.strokeStyle = tokens.palette[p.slot];
        ctx.lineWidth = 1.65;
        ctx.beginPath();
        ctx.moveTo(x - dx, y - dy);
        ctx.lineTo(x + dx, y + dy);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    function loop(now) {
      if (reducedMotionQuery.matches || document.hidden) {
        drawFrame(now, false);
        rafId = 0;
        return;
      }
      drawFrame(now, true);
      rafId = window.requestAnimationFrame(loop);
    }

    function restartCanvas() {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = 0;
      if (reducedMotionQuery.matches) drawFrame(0, false);
      else rafId = window.requestAnimationFrame(loop);
    }

    resizeCanvas();
    restartCanvas();

    window.addEventListener("resize", function () {
      resizeCanvas();
      drawFrame(performance.now(), false);
    });
    window.addEventListener(
      "pointermove",
      function (ev) {
        hasMoved = true;
        pointerActive = true;
        targetX = ev.clientX;
        targetY = ev.clientY;
      },
      { passive: true }
    );
    document.addEventListener("mouseleave", function () {
      pointerActive = false;
    });
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden && !reducedMotionQuery.matches && !rafId) {
        rafId = window.requestAnimationFrame(loop);
      }
    });
    if (themeToggle) {
      themeToggle.addEventListener("click", function () {
        const next = resolvedTheme() === "dark" ? "light" : "dark";
        document.documentElement.dataset.theme = next;
        try {
          localStorage.setItem("agy-tern-theme", next);
        } catch (err) {}
        syncThemeButton();
        tokens = readVisualTokens();
        drawFrame(performance.now(), false);
      });
    }
  }

  // 4. Unified Surface Stage + Interactive Dock Glide Demo + Lightbox
  const stageTabs = Array.from(document.querySelectorAll("[data-shot]"));
  const stageMedia = document.getElementById("stage-media");
  const demoStage = document.getElementById("demo-stage");
  const showcaseImg = document.getElementById("showcase-img");
  const showcaseCaption = document.getElementById("showcase-caption");
  const expandBtn = document.getElementById("open-lightbox-btn");
  const lightbox = document.getElementById("lightbox");
  const lightboxImg = document.getElementById("lightbox-img");
  const lightboxTitle = document.getElementById("lightbox-title");
  const closeLightboxBtn = document.getElementById("close-lightbox");

  let activeShotKey = "conversation";
  let lastTrigger = null;

  function selectStage(key) {
    for (const btn of stageTabs) {
      btn.setAttribute("aria-pressed", btn.dataset.shot === key ? "true" : "false");
    }
    if (key === "demo") {
      if (stageMedia) stageMedia.hidden = true;
      if (demoStage) demoStage.hidden = false;
      if (expandBtn) expandBtn.disabled = true;
      return;
    }
    const shot = SHOTS[key];
    if (!shot) return;
    activeShotKey = key;
    if (demoStage) demoStage.hidden = true;
    if (stageMedia) stageMedia.hidden = false;
    if (expandBtn) expandBtn.disabled = false;
    if (showcaseImg) {
      showcaseImg.src = shot.src;
      showcaseImg.alt = shot.alt;
    }
    if (showcaseCaption) showcaseCaption.textContent = shot.caption;
  }

  for (const btn of stageTabs) {
    btn.addEventListener("click", function () {
      selectStage(btn.dataset.shot);
    });
  }

  function openLightbox(triggerEl) {
    if (!lightbox || typeof lightbox.showModal !== "function") return;
    const shot = SHOTS[activeShotKey] || SHOTS.conversation;
    lastTrigger = triggerEl || null;
    if (lightboxImg) {
      lightboxImg.src = shot.src;
      lightboxImg.alt = shot.alt;
    }
    if (lightboxTitle) lightboxTitle.textContent = shot.caption;
    lightbox.showModal();
  }

  const openImgTrigger = document.getElementById("open-lightbox");
  if (openImgTrigger) openImgTrigger.addEventListener("click", function () { openLightbox(openImgTrigger); });
  if (expandBtn) expandBtn.addEventListener("click", function () { openLightbox(expandBtn); });
  if (closeLightboxBtn && lightbox) closeLightboxBtn.addEventListener("click", function () { lightbox.close(); });
  if (lightbox) {
    lightbox.addEventListener("click", function (ev) {
      if (ev.target === lightbox) lightbox.close();
    });
    lightbox.addEventListener("close", function () {
      if (lastTrigger && typeof lastTrigger.focus === "function") lastTrigger.focus();
    });
  }

  // Interactive Dock Glide Demo controls
  const chipModel = document.getElementById("chip-model");
  const chipEffort = document.getElementById("chip-effort");
  const MODELS = ["Gemini 3 Pro", "Orchestrator", "Gemini 3 Flash"];
  const EFFORTS = ["High", "Medium", "Low"];
  let modelIdx = 0;
  let effortIdx = 0;

  if (chipModel) {
    chipModel.addEventListener("click", function () {
      modelIdx = (modelIdx + 1) % MODELS.length;
      chipModel.textContent = `Model: ${MODELS[modelIdx]}`;
    });
  }
  if (chipEffort) {
    chipEffort.addEventListener("click", function () {
      effortIdx = (effortIdx + 1) % EFFORTS.length;
      chipEffort.textContent = `Effort: ${EFFORTS[effortIdx]}`;
    });
  }

  const demoForm = document.getElementById("demo-form");
  const demoInput = document.getElementById("demo-input");
  const demoStream = document.getElementById("demo-stream");
  const demoReset = document.getElementById("demo-reset");
  const demoChips = Array.from(document.querySelectorAll(".demo-suggest-chip"));

  function runDemoPrompt(raw) {
    const prompt = (raw || "").trim();
    if (!prompt || !demoStage || !demoStream) return;
    demoStage.dataset.dock = "floor";
    demoStream.textContent = "";

    const userBubble = document.createElement("div");
    userBubble.className = "demo-bubble-user";
    userBubble.textContent = prompt;
    demoStream.appendChild(userBubble);

    const diffBlock = document.createElement("div");
    diffBlock.className = "demo-diff-block";
    const diffLine = document.createElement("span");
    diffLine.textContent = `[${MODELS[modelIdx]} · ${EFFORTS[effortIdx]}] `;
    const diffStat = document.createElement("span");
    diffStat.className = "demo-diff-stat";
    diffStat.textContent = "Edit src/ui.tsx (+14 / -2)";
    diffBlock.appendChild(diffLine);
    diffBlock.appendChild(diffStat);
    demoStream.appendChild(diffBlock);

    const permBar = document.createElement("div");
    permBar.className = "demo-perm-bar";
    const permText = document.createElement("span");
    permText.textContent = "Permission request: run focused verification tests";
    const permActions = document.createElement("div");
    permActions.className = "demo-perm-actions";

    const allowBtn = document.createElement("button");
    allowBtn.type = "button";
    allowBtn.className = "perm-allow-btn";
    allowBtn.dataset.glass = "btn";
    allowBtn.textContent = "Allow once";
    const rejectBtn = document.createElement("button");
    rejectBtn.type = "button";
    rejectBtn.className = "perm-reject-btn";
    rejectBtn.dataset.glass = "btn";
    rejectBtn.textContent = "Reject once";

    function resolvePermission(choice) {
      permText.textContent = `Resolved with server optionId: "${choice}"`;
      allowBtn.disabled = true;
      rejectBtn.disabled = true;
    }

    allowBtn.addEventListener("click", function () { resolvePermission("allow_once"); });
    rejectBtn.addEventListener("click", function () { resolvePermission("reject_once"); });
    permActions.appendChild(allowBtn);
    permActions.appendChild(rejectBtn);
    permBar.appendChild(permText);
    permBar.appendChild(permActions);
    demoStream.appendChild(permBar);

    if (demoInput) demoInput.value = "";
  }

  if (demoForm) {
    demoForm.addEventListener("submit", function (ev) {
      ev.preventDefault();
      runDemoPrompt(demoInput ? demoInput.value : "");
    });
  }
  for (const chip of demoChips) {
    chip.addEventListener("click", function () {
      runDemoPrompt(chip.dataset.prompt || chip.textContent);
    });
  }
  if (demoReset && demoStage && demoStream) {
    demoReset.addEventListener("click", function () {
      demoStage.dataset.dock = "center";
      demoStream.textContent = "";
      if (demoInput) demoInput.value = "";
    });
  }

  // 5. Smoked Obsidian Protocol Inspector
  const pipeNodes = Array.from(document.querySelectorAll('.pipe-node[role="tab"]'));
  const protoTitle = document.getElementById("proto-title");
  const protoDesc = document.getElementById("proto-desc");
  const protoTransport = document.getElementById("proto-transport");
  const protoBoundary = document.getElementById("proto-boundary");
  const protoPayload = document.getElementById("proto-payload");

  const protocolReadout = document.getElementById("protocol-readout");
  const osDetailPanel = document.getElementById("os-detail-panel");

  function triggerSwap(el) {
    if (!el || reducedMotionQuery.matches) return;
    el.classList.remove("panel-swap");
    void el.offsetWidth;
    el.classList.add("panel-swap");
  }

  function selectProtocolNode(key) {
    const info = PROTOCOL_DATA[key];
    if (!info) return;
    for (const node of pipeNodes) {
      node.setAttribute("aria-selected", node.dataset.node === key ? "true" : "false");
    }
    if (protoTitle) {
      delete protoTitle.dataset.rawText;
      protoTitle.textContent = info.title;
      hydrateKineticWave(protoTitle);
    }
    if (protoDesc) protoDesc.textContent = info.desc;
    if (protoTransport) protoTransport.textContent = info.transport;
    if (protoBoundary) protoBoundary.textContent = info.boundary;
    if (protoPayload) {
      protoPayload.textContent = "";
      const code = document.createElement("code");
      code.textContent = info.payload;
      protoPayload.appendChild(code);
    }
    triggerSwap(protocolReadout);
  }

  for (const node of pipeNodes) {
    node.addEventListener("click", function () {
      selectProtocolNode(node.dataset.node);
    });
  }

  // 6. Keyboard-First Command Workbench
  const wbTriggers = Array.from(document.querySelectorAll('.wb-trigger[role="tab"]'));
  const wbTitle = document.getElementById("wb-title");
  const wbBadge = document.getElementById("wb-badge");
  const wbBody = document.getElementById("wb-body");

  const WORKBENCH_VIEWS = {
    dock: {
      title: "Centered Startup Composer & Keys",
      badge: "Interactive Motion",
      copy: "Empty desktop tabs open with the rounded 92ch composer centered below the logo crest. Typing any prompt glides the composer cleanly to the bottom floor while preserving scrollback focus.",
      metrics: [
        ["Idle State", "Centered Lift"],
        ["First Keypress", "Spring Glide to Floor"],
        ["Reduced Motion", "Instant Snap"],
      ],
      items: [
        ["Shift + Tab", "Cycle reasoning mode"],
        ["Ctrl + O", "Expand or collapse tool work"],
        ["Ctrl + V", "Attach screenshot image"],
      ],
    },
    subagents: {
      title: "Subagent Trees & Schema-Validated Modals",
      badge: "ACP Elicitation",
      copy: "Renders concurrent subagent task groups, unified code diffs, and structured elicitation/create dialogs over Tern with server-issued permission option IDs.",
      metrics: [
        ["Subagent Tree", "Grouped Cards"],
        ["Approvals", "allow_once / reject_once"],
        ["Modals", "Typed JSON Schema"],
      ],
      items: [
        ["SubagentGroupCard", "Streams concurrent tool calls cleanly"],
        ["Unified Diff Hunk", "Syntax + line numbers with one-click copy"],
        ["elicitation/create", "Keyboard-navigable choice & custom input"],
      ],
    },
    commands: {
      title: "Official Slash-Command & @File Parity",
      badge: "ACP + Local Registry",
      copy: "Direct autocomplete and execution parity for Antigravity commands, Orchestrator model presets, effort toggles, and fuzzy gitignored @file attachments.",
      metrics: [
        ["/model presets", "Orchestrator Ready"],
        ["@file match", "Fuzzy + Gitignored"],
        ["Prompt Queue", "/queue /templates"],
      ],
      items: [
        ["/model · /effort · /mode", "Configure reasoning model, depth, and approval mode"],
        ["/tasks · /changes · /rewind", "Inspect running tasks, git diff, or roll back state"],
        ["/account · /credits · /help", "Authenticate via official CLI and view quotas"],
      ],
    },
    exit: {
      title: "Clean Return-to-Shell on Ctrl+C or Quit",
      badge: "Process Lifecycle",
      copy: "When Tern launches agy-tern directly without a parent interactive shell, pressing Ctrl+C, clicking Quit, or running /quit closes ACP cleanly and replaces the process with your shell.",
      metrics: [
        ["Linux & macOS", "exec $SHELL -l"],
        ["Windows 11", "pwsh.exe / cmd.exe"],
        ["Shutdown Cleanup", "Cancels Open ACP"],
      ],
      items: [
        ["Ctrl+C / Quit / /quit", "Terminates agy subprocess before handing pane to shell"],
        ["AGY_TERN_NO_SHELL_FALLBACK=1", "Exits directly without spawning interactive shell"],
        ["No orphaned processes", "SIGINT / SIGTERM / SIGHUP forwarded cleanly"],
      ],
    },
    updater: {
      title: "Cross-Platform Self-Updater & Doctor",
      badge: "SHA-256 Verified",
      copy: "Run agy-tern update on Linux, macOS, or native Windows 11 to verify checksums against SHA256SUMS.txt, reject unsafe archive paths, update launchers, and refresh agy-tern-bridge.",
      metrics: [
        ["Checksum", "SHA-256 Required"],
        ["Archive Guard", "Rejects ../ and Links"],
        ["Startup Check", "Once Per 24 Hours"],
      ],
      items: [
        ["agy-tern update", "Downloads, verifies, swaps release, refreshes bridge"],
        ["agy-tern update --check", "Reads remote tag without changing local files"],
        ["agy-tern --doctor", "Verifies Bun, agy acp support, and Tern protocol"],
      ],
    },
  };

  function renderWorkbench(key) {
    const view = WORKBENCH_VIEWS[key];
    if (!view || !wbBody) return;
    for (const btn of wbTriggers) {
      btn.setAttribute("aria-selected", btn.dataset.wb === key ? "true" : "false");
    }
    if (wbTitle) wbTitle.textContent = view.title;
    if (wbBadge) wbBadge.textContent = view.badge;

    wbBody.textContent = "";
    const wrap = document.createElement("div");
    wrap.className = "wb-artifact-block";

    const p = document.createElement("p");
    p.className = "wb-copy";
    p.textContent = view.copy;
    wrap.appendChild(p);

    const grid = document.createElement("div");
    grid.className = "wb-kv-grid";
    for (const pair of view.metrics) {
      const m = document.createElement("div");
      m.className = "wb-metric";
      const k = document.createElement("span");
      k.className = "wb-metric-label";
      k.textContent = pair[0];
      const v = document.createElement("span");
      v.className = "wb-metric-val";
      v.textContent = pair[1];
      m.appendChild(k);
      m.appendChild(v);
      grid.appendChild(m);
    }
    wrap.appendChild(grid);

    const list = document.createElement("div");
    list.className = "wb-code-list";
    for (const item of view.items) {
      const row = document.createElement("div");
      row.className = "wb-code-item";
      const left = document.createElement("strong");
      left.textContent = item[0];
      const right = document.createElement("span");
      right.textContent = item[1];
      row.appendChild(left);
      row.appendChild(right);
      list.appendChild(row);
    }
    wrap.appendChild(list);

    wbBody.appendChild(wrap);
    triggerSwap(wbBody);
  }

  for (const btn of wbTriggers) {
    btn.addEventListener("click", function () {
      renderWorkbench(btn.dataset.wb);
    });
  }

  // 7. Interactive OS Installer Console
  const osBlades = Array.from(document.querySelectorAll('.os-blade[role="tab"]'));
  const osCmdText = document.getElementById("os-cmd-text");
  const osTransport = document.getElementById("os-transport");
  const osDeps = document.getElementById("os-deps");
  const osClip = document.getElementById("os-clip");
  const osExit = document.getElementById("os-exit");
  const osCopyBtn = document.getElementById("os-copy-btn");
  const osCopyLabel = document.getElementById("os-copy-label");
  let activeOsKey = "linux";
  let osCopyTimer = null;

  function selectOsDetail(key, shouldAnimate) {
    const profile = OS_PROFILES[key];
    if (!profile) return;
    activeOsKey = key;
    for (const blade of osBlades) {
      blade.setAttribute("aria-selected", blade.dataset.osDetail === key ? "true" : "false");
    }
    if (osCmdText) osCmdText.textContent = profile.cmd;
    if (osTransport) osTransport.textContent = profile.transport;
    if (osDeps) osDeps.textContent = profile.deps;
    if (osClip) osClip.textContent = profile.clip;
    if (osExit) osExit.textContent = profile.exit;
    if (osCopyLabel) osCopyLabel.textContent = "Copy command";
    if (shouldAnimate) triggerSwap(osDetailPanel);
  }

  selectOsDetail(detected.detail, false);

  for (const blade of osBlades) {
    blade.addEventListener("click", function () {
      selectOsDetail(blade.dataset.osDetail, true);
    });
  }

  if (osCopyBtn) {
    osCopyBtn.addEventListener("click", async function () {
      const profile = OS_PROFILES[activeOsKey];
      if (!profile) return;
      const ok = await writeClipboard(profile.cmd);
      if (osCopyLabel) osCopyLabel.textContent = ok ? "Copied" : "Copy failed";
      if (osCopyTimer) window.clearTimeout(osCopyTimer);
      osCopyTimer = window.setTimeout(function () {
        if (osCopyLabel) osCopyLabel.textContent = "Copy command";
      }, 2000);
    });
  }

  // 8. Unified Scroll Choreography & Section Reveals
  const scrollProgressEl = document.getElementById("scroll-progress");
  const heroStageEl = document.querySelector("[data-hero-stage]");
  const filmStageWrap = document.getElementById("film-stage-wrap");
  const riseWraps = Array.from(document.querySelectorAll("[data-scroll-rise]"));
  const wordmarkWrap = document.querySelector("[data-scroll-wordmark]");
  const reveals = Array.from(document.querySelectorAll(".reveal"));
  let scrollRafId = 0;

  function clamp01(val) {
    if (val <= 0) return 0;
    if (val >= 1) return 1;
    return val;
  }

  function easeOutCubic(t) {
    const inv = 1 - t;
    return 1 - inv * inv * inv;
  }

  function snapRestingScrollVars() {
    if (scrollProgressEl) scrollProgressEl.style.setProperty("--page-progress", "0");
    if (heroStageEl) heroStageEl.style.setProperty("--hero-out", "0");
    if (filmStageWrap) {
      filmStageWrap.style.setProperty("--film-enter", "1");
      filmStageWrap.style.setProperty("--film-exit", "0");
    }
    for (const el of riseWraps) {
      el.style.setProperty("--rise-p", "1");
    }
    if (wordmarkWrap) wordmarkWrap.style.setProperty("--wordmark-p", "1");
  }

  function updateScrollChoreography() {
    scrollRafId = 0;
    if (reducedMotionQuery.matches) {
      snapRestingScrollVars();
      return;
    }

    const vh = window.innerHeight || document.documentElement.clientHeight || 1;
    const docEl = document.documentElement;
    const maxScroll = Math.max(1, docEl.scrollHeight - vh);
    const pageProgress = clamp01((window.scrollY || window.pageYOffset || 0) / maxScroll);
    if (scrollProgressEl) {
      scrollProgressEl.style.setProperty("--page-progress", pageProgress.toFixed(4));
    }

    if (heroStageEl) {
      const heroRect = heroStageEl.getBoundingClientRect();
      const heroOut = clamp01(-heroRect.top / Math.max(1, heroRect.height * 0.72));
      heroStageEl.style.setProperty("--hero-out", heroOut.toFixed(4));
    }

    if (filmStageWrap) {
      const filmRect = filmStageWrap.getBoundingClientRect();
      const rawEnter = clamp01((vh * 0.96 - filmRect.top) / Math.max(1, vh * 0.74));
      const filmEnter = easeOutCubic(rawEnter);
      const rawExit = clamp01((vh * 0.36 - filmRect.bottom) / Math.max(1, vh * 0.50));
      const filmExit = rawExit * rawExit;
      filmStageWrap.style.setProperty("--film-enter", filmEnter.toFixed(4));
      filmStageWrap.style.setProperty("--film-exit", filmExit.toFixed(4));
    }

    for (const wrap of riseWraps) {
      const rect = wrap.getBoundingClientRect();
      const rawRise = clamp01((vh * 0.96 - rect.top) / Math.max(1, vh * 0.56));
      wrap.style.setProperty("--rise-p", easeOutCubic(rawRise).toFixed(4));
    }

    if (wordmarkWrap) {
      const wmRect = wordmarkWrap.getBoundingClientRect();
      const rawWm = clamp01((vh - wmRect.top) / Math.max(1, vh * 0.45));
      wordmarkWrap.style.setProperty("--wordmark-p", easeOutCubic(rawWm).toFixed(4));
    }
  }

  function scheduleScrollChoreography() {
    if (reducedMotionQuery.matches) {
      snapRestingScrollVars();
      return;
    }
    if (!scrollRafId) {
      scrollRafId = window.requestAnimationFrame(updateScrollChoreography);
    }
  }

  updateScrollChoreography();
  window.addEventListener("scroll", scheduleScrollChoreography, { passive: true });
  window.addEventListener("resize", scheduleScrollChoreography, { passive: true });

  function showAllReveals() {
    for (const el of reveals) {
      el.classList.add("is-visible");
    }
  }

  if ("IntersectionObserver" in window && !reducedMotionQuery.matches) {
    const revealObserver = new IntersectionObserver(
      function (entries) {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            revealObserver.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -6% 0px" }
    );
    for (const el of reveals) {
      revealObserver.observe(el);
    }
  } else {
    showAllReveals();
  }

  // 9. Pure Autoplay Video & Sound Toggle
  const introVideo = document.getElementById("intro-video");
  const filmViewport = document.getElementById("film-viewport");
  const filmAudioToggle = document.getElementById("film-audio-toggle");
  let filmInView = false;

  function syncAudioButton() {
    if (!introVideo || !filmAudioToggle) return;
    const soundOn = !introVideo.muted;
    filmAudioToggle.setAttribute("aria-pressed", soundOn ? "true" : "false");
    filmAudioToggle.setAttribute("aria-label", soundOn ? "Mute video" : "Unmute video");
  }

  function safePlayVideo() {
    if (!introVideo || reducedMotionQuery.matches || document.hidden) return;
    const playPromise = introVideo.play();
    if (playPromise && typeof playPromise.catch === "function") {
      playPromise.catch(function () {});
    }
  }

  function applyVideoMotionPreference() {
    if (!introVideo) return;
    if (reducedMotionQuery.matches) {
      introVideo.pause();
      introVideo.controls = true;
      if (filmAudioToggle) filmAudioToggle.hidden = true;
      showAllReveals();
      snapRestingScrollVars();
      return;
    }
    introVideo.controls = false;
    introVideo.loop = true;
    introVideo.playsInline = true;
    if (filmAudioToggle) filmAudioToggle.hidden = false;
    syncAudioButton();
    if (filmInView && !document.hidden) safePlayVideo();
    scheduleScrollChoreography();
  }

  if (introVideo) {
    introVideo.muted = true;
    introVideo.defaultMuted = true;
    introVideo.loop = true;
    introVideo.playsInline = true;
    applyVideoMotionPreference();

    if ("IntersectionObserver" in window && filmViewport) {
      const filmObserver = new IntersectionObserver(
        function (entries) {
          for (const entry of entries) {
            const visible = entry.isIntersecting && (entry.intersectionRatio >= 0.18 || entry.boundingClientRect.height > (window.innerHeight || 0));
            filmInView = visible;
            if (visible) safePlayVideo();
            else introVideo.pause();
          }
        },
        { threshold: [0, 0.18, 0.5] }
      );
      filmObserver.observe(filmViewport);
    } else {
      filmInView = true;
      safePlayVideo();
    }

    document.addEventListener("visibilitychange", function () {
      if (document.hidden) introVideo.pause();
      else if (filmInView) safePlayVideo();
    });

    if (filmAudioToggle) {
      filmAudioToggle.addEventListener("click", function () {
        introVideo.muted = !introVideo.muted;
        if (introVideo.paused) safePlayVideo();
        syncAudioButton();
      });
      introVideo.addEventListener("volumechange", syncAudioButton);
    }
  }

  if (typeof reducedMotionQuery.addEventListener === "function") {
    reducedMotionQuery.addEventListener("change", applyVideoMotionPreference);
  }

  // 10. Non-blocking GitHub release version hydration
  if (window.fetch) {
    window
      .fetch("https://api.github.com/repos/oktavsm/agy-tern/releases/latest", {
        headers: { Accept: "application/vnd.github+json" },
      })
      .then(function (res) {
        return res.ok ? res.json() : null;
      })
      .then(function (release) {
        if (!release || !release.tag_name) return;
        const els = document.querySelectorAll("[data-release-tag]");
        for (const el of els) {
          el.textContent = String(release.tag_name);
        }
      })
      .catch(function () {});
  }
})();
