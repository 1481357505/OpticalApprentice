// Restrained Chapter Audio Engine & Procedural Micro-Foley (100% Offline, Single AudioContext)
(function (root) {
  "use strict";

  const LEGACY_MUTE_KEY = "oa-muted-v1";
  const MUSIC_MUTE_KEY = "oa-music-muted-v1";
  const SFX_MUTE_KEY = "oa-sfx-muted-v1";
  const DEFAULT_MUSIC_GAIN = 0.24; // Gentle background level beneath crisp SFX transients
  const SWITCH_FADE_SEC = 0.5;
  const PAUSE_FADE_SEC = 0.08;
  const RESUME_FADE_SEC = 0.35;
  const TONE_RAMP_SEC = 0.45; // 300–600ms smooth transition for lens & front/back room acoustics

  const TRACK_FILES = {
    1: "assets/audio/chapter-01-piano.mp3",
    2: "assets/audio/chapter-02-acoustic.mp3",
    3: "assets/audio/chapter-03-ambient.mp3"
  };

  const CHAPTER_KEYS = {
    "first-sight": 1,
    "against-the-lens": 1,
    "tower-vanishing-floor": 1,
    "gate-bridge": 1,
    "under-bridge": 1,
    "boarding-lift": 1,
    "second-stone": 2,
    "long-bridge-underpass": 2,
    "door-once-passed": 2,
    "halfway-lift": 3,
    "paper-reverse": 3,
    "last-page": 3
  };

  let ctx = null;
  let noiseBuf = null;
  let musicBus = null;
  let musicLp = null;
  let musicShelf = null;
  let musicDry = null;
  let musicSpaceSend = null;
  let sfxBus = null;

  const initialPrefs = loadAudioPrefs();
  let musicMuted = initialPrefs.musicMuted;
  let sfxMuted = initialPrefs.sfxMuted;
  const lastAt = Object.create(null);

  const decodedBuffers = Object.create(null);
  const rawBuffers = Object.create(null);
  const fetchPromises = Object.create(null);
  const decodePromises = Object.create(null);
  const retryAfter = Object.create(null);
  const chapterOffsets = Object.create(null);

  let activePlayer = null; // { chapter, src, gain, startedAt, startOffset, duration }
  let activeHtmlAudio = null; // { chapter, el } fallback when Web Audio decode fails on mobile
  const fadingPlayers = new Set();
  let desiredMusic = { enabled: false, chapter: 0, room: 0, lensMode: "none", hidden: false };
  let lastToneKey = "";
  let requestGen = 0;
  let loadingChapter = 0;
  let lastAudioError = "";

  function safeGetStorage(key) {
    try {
      return root.localStorage ? root.localStorage.getItem(key) : null;
    } catch (_e) {
      return null;
    }
  }

  function safeSetStorage(key, val) {
    try {
      if (root.localStorage) root.localStorage.setItem(key, val);
    } catch (_e) {
      // Ignore storage errors.
    }
  }

  function loadAudioPrefs() {
    const legacy = safeGetStorage(LEGACY_MUTE_KEY) === "1";
    const mRaw = safeGetStorage(MUSIC_MUTE_KEY);
    const sRaw = safeGetStorage(SFX_MUTE_KEY);
    return {
      musicMuted: mRaw === null ? legacy : mRaw === "1",
      sfxMuted: sRaw === null ? legacy : sRaw === "1"
    };
  }

  function saveAudioPrefs() {
    safeSetStorage(MUSIC_MUTE_KEY, musicMuted ? "1" : "0");
    safeSetStorage(SFX_MUTE_KEY, sfxMuted ? "1" : "0");
    safeSetStorage(LEGACY_MUTE_KEY, musicMuted && sfxMuted ? "1" : "0");
  }

  function resolveChapter(levelOrKey) {
    if (typeof levelOrKey === "number") {
      return levelOrKey >= 1 && levelOrKey <= 3 ? levelOrKey : 0;
    }
    if (!levelOrKey) return 0;
    if (typeof levelOrKey === "string") {
      const m = levelOrKey.match(/^([1-3])-/);
      if (m) return Number(m[1]);
      if (CHAPTER_KEYS[levelOrKey]) return CHAPTER_KEYS[levelOrKey];
      if (levelOrKey.startsWith("第一章")) return 1;
      if (levelOrKey.startsWith("第二章")) return 2;
      if (levelOrKey.startsWith("第三章")) return 3;
      return 0;
    }
    if (typeof levelOrKey.id === "string") {
      const m = levelOrKey.id.match(/^([1-3])-/);
      if (m) return Number(m[1]);
    }
    const key = levelOrKey.editorSourceKey || levelOrKey.key;
    if (key && CHAPTER_KEYS[key]) return CHAPTER_KEYS[key];
    if (typeof levelOrKey.chapter === "string") {
      if (levelOrKey.chapter.startsWith("第一章")) return 1;
      if (levelOrKey.chapter.startsWith("第二章")) return 2;
      if (levelOrKey.chapter.startsWith("第三章")) return 3;
    }
    return 0;
  }

  function computeAcousticTarget(chapter, room, lensMode) {
    const isBackPage = chapter === 3 && room === 1;
    const mode = lensMode === "convex" || lensMode === "concave" ? lensMode : "none";
    if (isBackPage) {
      if (mode === "convex") return { lpHz: 2350, shelfDb: -1.0, dry: 0.83, wet: 0.18, key: "1|convex" };
      if (mode === "concave") return { lpHz: 1250, shelfDb: -4.5, dry: 0.88, wet: 0.06, key: "1|concave" };
      return { lpHz: 1650, shelfDb: -3.2, dry: 0.86, wet: 0.11, key: "1|none" };
    }
    if (mode === "convex") return { lpHz: 16500, shelfDb: 2.4, dry: 0.94, wet: 0.14, key: "0|convex" };
    if (mode === "concave") return { lpHz: 2600, shelfDb: -2.5, dry: 1.04, wet: 0.005, key: "0|concave" };
    return { lpHz: 14000, shelfDb: 0.0, dry: 1.0, wet: 0.03, key: "0|none" };
  }

  function applyAcousticTone(immediate = false) {
    if (!ctx || !musicLp || !musicShelf || !musicDry || !musicSpaceSend) return;
    const target = computeAcousticTarget(desiredMusic.chapter, desiredMusic.room, desiredMusic.lensMode);
    if (!immediate && target.key === lastToneKey) return;
    lastToneKey = target.key;

    const now = ctx.currentTime;
    const dur = immediate ? 0.02 : TONE_RAMP_SEC;
    const maxLp = Math.max(2000, ((ctx.sampleRate || 44100) * 0.45));
    const safeLpHz = Math.min(target.lpHz, maxLp);

    musicLp.frequency.cancelScheduledValues(now);
    musicShelf.gain.cancelScheduledValues(now);
    musicDry.gain.cancelScheduledValues(now);
    musicSpaceSend.gain.cancelScheduledValues(now);

    if (immediate) {
      musicLp.frequency.setValueAtTime(safeLpHz, now);
      musicShelf.gain.setValueAtTime(target.shelfDb, now);
      musicDry.gain.setValueAtTime(target.dry, now);
      musicSpaceSend.gain.setValueAtTime(target.wet, now);
    } else {
      musicLp.frequency.setValueAtTime(Math.min(maxLp, Math.max(40, musicLp.frequency.value)), now);
      musicLp.frequency.exponentialRampToValueAtTime(Math.max(40, safeLpHz), now + dur);
      musicShelf.gain.setValueAtTime(musicShelf.gain.value, now);
      musicShelf.gain.linearRampToValueAtTime(target.shelfDb, now + dur);
      musicDry.gain.setValueAtTime(musicDry.gain.value, now);
      musicDry.gain.linearRampToValueAtTime(target.dry, now + dur);
      musicSpaceSend.gain.setValueAtTime(musicSpaceSend.gain.value, now);
      musicSpaceSend.gain.linearRampToValueAtTime(target.wet, now + dur);
    }
  }

  function ensureBuses(ac) {
    if (!musicBus) {
      const now = ac.currentTime;
      musicBus = ac.createGain();
      musicBus.gain.setValueAtTime(DEFAULT_MUSIC_GAIN, now);

      musicLp = ac.createBiquadFilter();
      musicLp.type = "lowpass";
      musicLp.Q.setValueAtTime(0.65, now);

      musicShelf = ac.createBiquadFilter();
      musicShelf.type = "highshelf";
      musicShelf.frequency.setValueAtTime(2800, now);

      musicDry = ac.createGain();
      musicSpaceSend = ac.createGain();

      // Lightweight dual-tap damped early-reflection space tail (mobile CPU friendly, zero convolution lag)
      const tapA = ac.createDelay(0.2);
      tapA.delayTime.setValueAtTime(0.043, now);
      const tapB = ac.createDelay(0.2);
      tapB.delayTime.setValueAtTime(0.071, now);
      const dampLp = ac.createBiquadFilter();
      dampLp.type = "lowpass";
      dampLp.frequency.setValueAtTime(2100, now);
      dampLp.Q.setValueAtTime(0.5, now);
      const fb = ac.createGain();
      fb.gain.setValueAtTime(0.24, now);
      const spaceOut = ac.createGain();
      spaceOut.gain.setValueAtTime(0.65, now);

      musicBus.connect(musicLp);
      musicLp.connect(musicShelf);
      musicShelf.connect(musicDry);
      musicDry.connect(ac.destination);

      musicShelf.connect(musicSpaceSend);
      musicSpaceSend.connect(tapA);
      tapA.connect(dampLp);
      tapA.connect(tapB);
      tapB.connect(dampLp);
      dampLp.connect(fb);
      fb.connect(tapA);
      dampLp.connect(spaceOut);
      spaceOut.connect(ac.destination);

      lastToneKey = "";
      applyAcousticTone(true);
    }
    if (!sfxBus) {
      sfxBus = ac.createGain();
      sfxBus.gain.setValueAtTime(1, ac.currentTime);
      sfxBus.connect(ac.destination);
    }
  }

  function ensureContext() {
    if (musicMuted && sfxMuted) return null;
    const AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return null;
    try {
      if (!ctx) {
        ctx = new AC();
        ctx.onstatechange = () => {
          if (ctx && ctx.state === "running") {
            refreshMusic(RESUME_FADE_SEC);
          }
        };
      }
      if (ctx.state !== "running") {
        // Silent 1-sample kick improves AudioContext unlock reliability on iOS Safari & WeChat WebView.
        try {
          const b = ctx.createBuffer(1, 1, 22050);
          const s = ctx.createBufferSource();
          s.buffer = b;
          s.connect(ctx.destination);
          s.start(0);
        } catch (_e) { /* noop */ }
        ctx.resume().then(() => {
          refreshMusic(RESUME_FADE_SEC);
        }).catch(() => {});
      }
      if (!noiseBuf && ctx) {
        const len = Math.floor(ctx.sampleRate * 0.25);
        noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = noiseBuf.getChannelData(0);
        let b0 = 0;
        for (let i = 0; i < len; i++) {
          const w = Math.random() * 2 - 1;
          b0 = 0.82 * b0 + 0.18 * w;
          data[i] = b0;
        }
      }
      ensureBuses(ctx);
      if (
        !musicMuted &&
        desiredMusic.enabled &&
        !desiredMusic.hidden &&
        desiredMusic.chapter >= 1 &&
        (!activePlayer || activePlayer.chapter !== desiredMusic.chapter)
      ) {
        // Inside a real user gesture on online mobile/WeChat, start streaming <audio> immediately
        // if the decoded Web Audio buffer isn't ready yet so BGM begins in <1s without waiting for full download.
        if (!decodedBuffers[desiredMusic.chapter] && !hasInlineTrack(desiredMusic.chapter)) {
          tryStartHtmlAudioFallback(desiredMusic.chapter);
        }
        if (loadingChapter !== desiredMusic.chapter) {
          refreshMusic(RESUME_FADE_SEC);
        }
      } else if (activeHtmlAudio && activeHtmlAudio.el.paused && !musicMuted && desiredMusic.enabled && !desiredMusic.hidden) {
        const pr = activeHtmlAudio.el.play();
        if (pr && typeof pr.catch === "function") {
          pr.catch((err) => {
            lastAudioError = "html-resume:" + (err && err.name ? err.name : String(err));
          });
        }
      }
      return ctx;
    } catch (_e) {
      return null;
    }
  }

  function base64ToArrayBuffer(b64) {
    const bin = root.atob(b64);
    const len = bin.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }

  function decodeBufferCompat(ac, arrayBuf) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const done = (buf) => {
        if (!settled) {
          settled = true;
          resolve(buf);
        }
      };
      const fail = (err) => {
        if (!settled) {
          settled = true;
          reject(err);
        }
      };
      try {
        const ret = ac.decodeAudioData(arrayBuf, done, fail);
        if (ret && typeof ret.then === "function") ret.then(done, fail);
      } catch (err) {
        fail(err);
      }
    });
  }

  function fetchChapterBytes(ch) {
    if (rawBuffers[ch]) return Promise.resolve(rawBuffers[ch]);
    if (fetchPromises[ch]) return fetchPromises[ch];
    if (!TRACK_FILES[ch]) return Promise.resolve(null);
    if (typeof root.fetch !== "function" || (root.location && root.location.protocol === "file:")) {
      return Promise.resolve(null);
    }
    fetchPromises[ch] = root.fetch(TRACK_FILES[ch])
      .then((r) => {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.arrayBuffer();
      })
      .then((ab) => {
        delete fetchPromises[ch];
        if (!ab || !ab.byteLength) return null;
        rawBuffers[ch] = ab;
        return ab;
      })
      .catch((err) => {
        delete fetchPromises[ch];
        lastAudioError = "fetch:" + (err && err.message ? err.message : String(err));
        retryAfter[ch] = Date.now() + 2500;
        if (root.console && typeof root.console.warn === "function") {
          root.console.warn("[OA.Audio] Failed to fetch chapter " + ch + " music:", err);
        }
        return null;
      });
    return fetchPromises[ch];
  }

  function preloadChapter(levelOrKey) {
    if (musicMuted) return;
    const ch = resolveChapter(levelOrKey);
    if (!ch || decodedBuffers[ch] || rawBuffers[ch]) return;
    const inline = root.OA_INLINE_AUDIO && root.OA_INLINE_AUDIO[ch];
    if (typeof inline === "string" && inline.length > 0) return;
    fetchChapterBytes(ch);
  }

  function loadChapterBuffer(ac, ch) {
    if (decodedBuffers[ch]) return Promise.resolve(decodedBuffers[ch]);
    if (decodePromises[ch]) return decodePromises[ch];
    if (!TRACK_FILES[ch]) return Promise.resolve(null);
    if (retryAfter[ch] && Date.now() < retryAfter[ch]) return Promise.resolve(null);

    const inline = root.OA_INLINE_AUDIO && root.OA_INLINE_AUDIO[ch];
    let p;
    if (typeof inline === "string" && inline.length > 0) {
      p = Promise.resolve()
        .then(() => base64ToArrayBuffer(inline))
        .then((ab) => decodeBufferCompat(ac, ab));
    } else if (typeof root.fetch === "function" && (!root.location || root.location.protocol !== "file:")) {
      p = fetchChapterBytes(ch).then((ab) => {
        if (!ab) return null;
        // Clone so detached ArrayBuffer never corrupts cached bytes on retry.
        return decodeBufferCompat(ac, ab.slice(0));
      });
    } else {
      return Promise.resolve(null);
    }

    decodePromises[ch] = p
      .then((buf) => {
        delete decodePromises[ch];
        if (!buf || !(buf.duration > 0)) {
          retryAfter[ch] = Date.now() + 2500;
          return null;
        }
        delete retryAfter[ch];
        delete rawBuffers[ch];
        decodedBuffers[ch] = buf;
        return buf;
      })
      .catch((err) => {
        delete decodePromises[ch];
        lastAudioError = "decode:" + (err && err.message ? err.message : String(err));
        retryAfter[ch] = Date.now() + 3000;
        if (root.console && typeof root.console.warn === "function") {
          root.console.warn("[OA.Audio] Failed to decode chapter " + ch + " music:", err);
        }
        return null;
      });
    return decodePromises[ch];
  }

  function hasInlineTrack(ch) {
    const inline = root.OA_INLINE_AUDIO && root.OA_INLINE_AUDIO[ch];
    return typeof inline === "string" && inline.length > 0;
  }

  let sharedHtmlEl = null;

  function stopHtmlAudioFallback() {
    if (!activeHtmlAudio) return;
    const h = activeHtmlAudio;
    activeHtmlAudio = null;
    try {
      if (Number.isFinite(h.el.currentTime) && h.el.currentTime > 0) {
        chapterOffsets[h.chapter] = h.el.currentTime;
      }
      h.el.pause();
    } catch (_e) { /* noop */ }
  }

  function tryStartHtmlAudioFallback(ch) {
    if (typeof root.Audio !== "function" || !TRACK_FILES[ch]) return false;
    if (hasInlineTrack(ch)) return false;
    if (root.location && root.location.protocol === "file:") return false;
    if (musicMuted || !desiredMusic.enabled || desiredMusic.hidden || desiredMusic.chapter !== ch) return false;
    if (activeHtmlAudio && activeHtmlAudio.chapter === ch) {
      if (activeHtmlAudio.el.paused) {
        const pr = activeHtmlAudio.el.play();
        if (pr && typeof pr.catch === "function") {
          pr.catch((err) => {
            lastAudioError = "html-play:" + (err && err.name ? err.name : String(err));
          });
        }
      }
      return true;
    }
    stopHtmlAudioFallback();
    try {
      if (!sharedHtmlEl) {
        sharedHtmlEl = new root.Audio();
        sharedHtmlEl.loop = true;
        sharedHtmlEl.preload = "auto";
        sharedHtmlEl.playsInline = true;
        if (typeof sharedHtmlEl.setAttribute === "function") {
          sharedHtmlEl.setAttribute("playsinline", "");
          sharedHtmlEl.setAttribute("webkit-playsinline", "");
        }
        sharedHtmlEl.addEventListener("error", () => {
          const code = sharedHtmlEl.error ? sharedHtmlEl.error.code : "unknown";
          lastAudioError = "html-err:" + code;
        });
      }
      const el = sharedHtmlEl;
      const targetSrc = TRACK_FILES[ch];
      if (el.dataset ? el.dataset.oaTrack !== targetSrc : el._oaTrack !== targetSrc) {
        el.src = targetSrc;
        if (el.dataset) el.dataset.oaTrack = targetSrc;
        el._oaTrack = targetSrc;
      }
      el.volume = DEFAULT_MUSIC_GAIN;
      const offset = chapterOffsets[ch] || 0;
      if (offset > 0) {
        if (el.readyState >= 1 && el.duration > 0) {
          try { el.currentTime = offset % el.duration; } catch (_e) { /* noop */ }
        } else {
          el.addEventListener("loadedmetadata", () => {
            try {
              if (el.duration > 0) el.currentTime = offset % el.duration;
            } catch (_e) { /* noop */ }
          }, { once: true });
        }
      }
      activeHtmlAudio = { chapter: ch, el };
      const pr = el.play();
      if (pr && typeof pr.catch === "function") {
        pr.catch((err) => {
          lastAudioError = "html-play:" + (err && err.name ? err.name : String(err));
        });
      }
      return true;
    } catch (err) {
      lastAudioError = "html-init:" + (err && err.message ? err.message : String(err));
      activeHtmlAudio = null;
      return false;
    }
  }

  function savePlayerOffset(p) {
    if (!p || !ctx) return;
    const elapsed = Math.max(0, ctx.currentTime - p.startedAt);
    chapterOffsets[p.chapter] = p.duration > 0 ? (p.startOffset + elapsed) % p.duration : 0;
  }

  function disposePlayer(p) {
    fadingPlayers.delete(p);
    try { p.src.onended = null; } catch (_e) { /* noop */ }
    try { p.src.disconnect(); } catch (_e) { /* noop */ }
    try { p.gain.disconnect(); } catch (_e) { /* noop */ }
  }

  function stopActivePlayer(fadeSec = PAUSE_FADE_SEC) {
    if (!activePlayer) return;
    const p = activePlayer;
    activePlayer = null;
    savePlayerOffset(p);
    if (!ctx) {
      try { p.src.stop(); } catch (_e) { /* noop */ }
      disposePlayer(p);
      return;
    }
    const now = ctx.currentTime;
    try {
      p.gain.gain.cancelScheduledValues(now);
      p.gain.gain.setValueAtTime(Math.max(0.0001, p.gain.gain.value), now);
      if (fadeSec > 0.01) {
        p.gain.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
        fadingPlayers.add(p);
        p.src.onended = () => disposePlayer(p);
        p.src.stop(now + fadeSec + 0.02);
      } else {
        p.gain.gain.setValueAtTime(0.0001, now);
        p.src.stop(now);
        disposePlayer(p);
      }
    } catch (_e) {
      disposePlayer(p);
    }
  }

  function stopAllFadingNow() {
    for (const p of Array.from(fadingPlayers)) {
      try { p.src.stop(); } catch (_e) { /* noop */ }
      disposePlayer(p);
    }
  }

  function startPlayer(ac, ch, buf, fadeSec) {
    ensureBuses(ac);
    const duration = buf.duration;
    const startOffset = duration > 0 ? (chapterOffsets[ch] || 0) % duration : 0;
    const now = ac.currentTime;

    const src = ac.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.loopStart = 0;
    src.loopEnd = duration;

    const gain = ac.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(1, now + Math.max(0.02, fadeSec));

    src.connect(gain);
    gain.connect(musicBus);

    const player = { chapter: ch, src, gain, startedAt: now, startOffset, duration };
    src.onended = () => {
      if (activePlayer === player) activePlayer = null;
      disposePlayer(player);
    };
    activePlayer = player;
    src.start(now, startOffset);
  }

  function refreshMusic(fadeSec = SWITCH_FADE_SEC) {
    const ch = desiredMusic.chapter;
    const shouldPlay =
      !musicMuted &&
      desiredMusic.enabled &&
      !desiredMusic.hidden &&
      ch >= 1 &&
      ch <= 3 &&
      ctx &&
      ctx.state === "running";

    if (!shouldPlay) {
      requestGen += 1;
      loadingChapter = 0;
      stopActivePlayer(musicMuted || desiredMusic.hidden ? PAUSE_FADE_SEC : fadeSec);
      stopHtmlAudioFallback();
      if (musicMuted || desiredMusic.hidden) stopAllFadingNow();
      return;
    }

    if (activePlayer && activePlayer.chapter === ch) {
      // Same chapter: preserve continuous looping source & playback progress, smoothly updating lens/room acoustics!
      applyAcousticTone(false);
      return;
    }

    if (decodedBuffers[ch]) {
      loadingChapter = 0;
      stopHtmlAudioFallback();
      const hadPlayer = !!activePlayer;
      stopActivePlayer(fadeSec);
      applyAcousticTone(!hadPlayer);
      startPlayer(ctx, ch, decodedBuffers[ch], fadeSec);
      return;
    }

    // Already loading this exact chapter — keep in-flight fetch/decode untouched!
    if (loadingChapter === ch && decodePromises[ch]) {
      applyAcousticTone(false);
      return;
    }

    const gen = ++requestGen;
    loadingChapter = ch;
    const ac = ctx;
    // Fade out previous chapter while fetching/decoding the requested chapter asynchronously.
    stopActivePlayer(fadeSec);
    if (activeHtmlAudio && activeHtmlAudio.chapter !== ch) {
      stopHtmlAudioFallback();
    }
    // Online mobile/WeChat: start streaming <audio> immediately while Web Audio finishes fetching/decoding.
    if (!rawBuffers[ch] && !hasInlineTrack(ch)) {
      tryStartHtmlAudioFallback(ch);
    }
    loadChapterBuffer(ac, ch).then((buf) => {
      if (gen !== requestGen) return;
      loadingChapter = 0;
      if (
        musicMuted ||
        !desiredMusic.enabled ||
        desiredMusic.hidden ||
        desiredMusic.chapter !== ch ||
        !ctx ||
        ctx.state !== "running"
      ) {
        return;
      }
      if (!buf) {
        tryStartHtmlAudioFallback(ch);
        return;
      }
      if (activePlayer && activePlayer.chapter === ch) return;
      const wasStreaming = !!(activeHtmlAudio && activeHtmlAudio.chapter === ch && !activeHtmlAudio.el.paused);
      stopHtmlAudioFallback();
      const had = !!activePlayer || wasStreaming;
      stopActivePlayer(fadeSec);
      applyAcousticTone(!had);
      startPlayer(ctx, ch, buf, wasStreaming ? 0.16 : fadeSec);
    });
  }

  function syncMusic(levelOrKey, room, enabled, lensMode = "none") {
    const nextEnabled = !!enabled;
    const nextChapter = nextEnabled ? resolveChapter(levelOrKey) : 0;
    const nextRoom = room === 1 ? 1 : 0;
    const nextLensMode = lensMode === "convex" || lensMode === "concave" ? lensMode : "none";
    const chapterChanged = nextChapter !== desiredMusic.chapter;
    const enabledChanged = nextEnabled !== desiredMusic.enabled;
    const toneChanged = nextRoom !== desiredMusic.room || nextLensMode !== desiredMusic.lensMode;
    desiredMusic.enabled = nextEnabled;
    desiredMusic.chapter = nextChapter;
    desiredMusic.room = nextRoom;
    desiredMusic.lensMode = nextLensMode;
    if (!nextEnabled || !nextChapter) {
      requestGen += 1;
      loadingChapter = 0;
      stopActivePlayer(PAUSE_FADE_SEC);
      stopHtmlAudioFallback();
      return;
    }
    if (chapterChanged) preloadChapter(nextChapter);
    if (chapterChanged || enabledChanged || (!activePlayer && !activeHtmlAudio)) {
      refreshMusic(chapterChanged ? SWITCH_FADE_SEC : RESUME_FADE_SEC);
    } else if (toneChanged) {
      applyAcousticTone(false);
    }
  }

  function setMusicHidden(hidden) {
    const nextHidden = !!hidden;
    if (nextHidden === desiredMusic.hidden) return;
    desiredMusic.hidden = nextHidden;
    if (nextHidden) {
      requestGen += 1;
      loadingChapter = 0;
      stopActivePlayer(0);
      stopHtmlAudioFallback();
      stopAllFadingNow();
    } else {
      refreshMusic(RESUME_FADE_SEC);
    }
  }

  function throttled(kind, minGapMs) {
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (lastAt[kind] && now - lastAt[kind] < minGapMs) return true;
    lastAt[kind] = now;
    return false;
  }

  function tone(ac, type, f0, f1, dur, peak, delay = 0) {
    const t0 = ac.currentTime + delay;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t0);
    if (f1 !== f0) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    }
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + Math.min(0.008, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(sfxBus || ac.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.01);
  }

  function swish(ac, freqStart, freqEnd, q, dur, peak) {
    if (!noiseBuf) return;
    const t0 = ac.currentTime;
    const src = ac.createBufferSource();
    src.buffer = noiseBuf;
    const filt = ac.createBiquadFilter();
    filt.type = "bandpass";
    filt.Q.setValueAtTime(q, t0);
    filt.frequency.setValueAtTime(freqStart, t0);
    if (freqEnd !== freqStart) {
      filt.frequency.exponentialRampToValueAtTime(freqEnd, t0 + dur);
    }
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + dur * 0.22);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filt);
    filt.connect(g);
    g.connect(sfxBus || ac.destination);
    src.start(t0);
    src.stop(t0 + dur + 0.01);
  }

  function play(kind) {
    if (sfxMuted) return;
    const ac = ensureContext();
    if (!ac || ac.state !== "running") return;

    try {
      if (kind === "mount") {
        if (throttled("mount", 50)) return;
        tone(ac, "triangle", 255, 165, 0.048, 0.055);
        swish(ac, 900, 620, 2.2, 0.032, 0.025);
      } else if (kind === "stow") {
        if (throttled("stow", 50)) return;
        tone(ac, "triangle", 190, 122, 0.046, 0.048);
        swish(ac, 680, 440, 2.0, 0.03, 0.02);
      } else if (kind === "arm") {
        if (throttled("arm", 45)) return;
        tone(ac, "sine", 420, 510, 0.028, 0.032);
      } else if (kind === "join") {
        // One short, damped mechanical catch, sharing the magnet cooldown.
        if (throttled("snap", 140)) return;
        swish(ac, 1380, 500, 2.6, 0.039, 0.028);
        tone(ac, "sine", 460, 152, 0.072, 0.046);
      } else if (kind === "snap") {
        if (throttled("snap", 140)) return;
        tone(ac, "sine", 860, 920, 0.032, 0.028);
      } else if (kind === "block") {
        if (throttled("block", 180)) return;
        tone(ac, "triangle", 112, 74, 0.058, 0.05);
      } else if (kind === "step") {
        if (throttled("step", 165)) return;
        swish(ac, 1150, 880, 1.8, 0.024, 0.016);
      } else if (kind === "land") {
        if (throttled("land", 90)) return;
        tone(ac, "sine", 142, 68, 0.068, 0.055);
        swish(ac, 540, 320, 1.6, 0.042, 0.024);
      } else if (kind === "flip") {
        if (throttled("flip", 120)) return;
        swish(ac, 640, 1280, 1.3, 0.135, 0.038);
      } else if (kind === "win") {
        if (throttled("win", 350)) return;
        tone(ac, "sine", 392.0, 392.0, 0.34, 0.048, 0);
        tone(ac, "triangle", 587.33, 587.33, 0.52, 0.042, 0.09);
      }
    } catch (_e) {
      // Never allow audio synthesis to interrupt gameplay.
    }
  }

  function setMusicMuted(val) {
    musicMuted = !!val;
    saveAudioPrefs();
    if (musicMuted) {
      requestGen += 1;
      loadingChapter = 0;
      stopActivePlayer(PAUSE_FADE_SEC);
      stopHtmlAudioFallback();
      stopAllFadingNow();
    } else {
      // Allow immediate retry when user explicitly turns music back on.
      for (const k of Object.keys(retryAfter)) delete retryAfter[k];
      ensureContext();
      refreshMusic(RESUME_FADE_SEC);
    }
    return musicMuted;
  }

  function setSfxMuted(val) {
    sfxMuted = !!val;
    saveAudioPrefs();
    if (!sfxMuted) ensureContext();
    return sfxMuted;
  }

  root.OA = root.OA || {};
  root.OA.Audio = {
    unlock: ensureContext,
    preloadChapter,
    resolveChapter,
    play,
    syncMusic,
    setMusicHidden,
    isMusicMuted: () => musicMuted,
    setMusicMuted,
    toggleMusic: () => setMusicMuted(!musicMuted),
    isSfxMuted: () => sfxMuted,
    setSfxMuted,
    toggleSfx: () => {
      const next = setSfxMuted(!sfxMuted);
      if (!next) play("arm");
      return next;
    },
    isMuted: () => musicMuted && sfxMuted,
    setMuted: (val) => {
      const m = !!val;
      musicMuted = m;
      sfxMuted = m;
      saveAudioPrefs();
      if (m) {
        requestGen += 1;
        loadingChapter = 0;
        stopActivePlayer(PAUSE_FADE_SEC);
        stopHtmlAudioFallback();
        stopAllFadingNow();
      } else {
        for (const k of Object.keys(retryAfter)) delete retryAfter[k];
        ensureContext();
        refreshMusic(RESUME_FADE_SEC);
      }
      return m;
    },
    toggleMute: () => {
      const next = !(musicMuted && sfxMuted);
      musicMuted = next;
      sfxMuted = next;
      saveAudioPrefs();
      if (next) {
        requestGen += 1;
        loadingChapter = 0;
        stopActivePlayer(PAUSE_FADE_SEC);
        stopHtmlAudioFallback();
        stopAllFadingNow();
      } else {
        for (const k of Object.keys(retryAfter)) delete retryAfter[k];
        ensureContext();
        refreshMusic(RESUME_FADE_SEC);
        play("arm");
      }
      return next;
    },
    getMusicState: () => {
      const ch = desiredMusic.chapter;
      const tone = computeAcousticTarget(ch, desiredMusic.room, desiredMusic.lensMode);
      const bufInfo = decodedBuffers[ch]
        ? "dec:" + Math.round(decodedBuffers[ch].duration) + "s"
        : rawBuffers[ch]
        ? "raw:" + Math.round(rawBuffers[ch].byteLength / 1024) + "K"
        : fetchPromises[ch]
        ? "fetching"
        : decodePromises[ch]
        ? "decoding"
        : "empty";
      const htmlInfo = activeHtmlAudio
        ? `rs=${activeHtmlAudio.el.readyState},ns=${activeHtmlAudio.el.networkState},${activeHtmlAudio.el.paused ? "paused" : "play"},t=${(activeHtmlAudio.el.currentTime || 0).toFixed(1)}`
        : "none";
      const base = {
        muted: musicMuted,
        sr: ctx ? ctx.sampleRate : 0,
        ctxState: ctx ? ctx.state : "none",
        loadingChapter,
        bufInfo,
        htmlInfo,
        lastError: lastAudioError,
        room: desiredMusic.room,
        lensMode: desiredMusic.lensMode,
        tone
      };
      if (activeHtmlAudio && !activeHtmlAudio.el.paused) {
        return {
          ...base,
          chapter: activeHtmlAudio.chapter,
          playing: true,
          fallback: "html-audio",
          offset: activeHtmlAudio.el.currentTime || 0,
          duration: activeHtmlAudio.el.duration || 0,
          gain: DEFAULT_MUSIC_GAIN
        };
      }
      if (!activePlayer || !ctx) {
        return {
          ...base,
          chapter: ch,
          playing: false,
          fallback: activeHtmlAudio ? "html-audio-paused" : null,
          offset: chapterOffsets[ch] || 0,
          duration: decodedBuffers[ch]?.duration || 0,
          gain: musicBus ? musicBus.gain.value : DEFAULT_MUSIC_GAIN
        };
      }
      const elapsed = Math.max(0, ctx.currentTime - activePlayer.startedAt);
      const offset = activePlayer.duration > 0 ? (activePlayer.startOffset + elapsed) % activePlayer.duration : 0;
      return {
        ...base,
        chapter: activePlayer.chapter,
        playing: true,
        fallback: null,
        offset,
        duration: activePlayer.duration,
        gain: musicBus ? musicBus.gain.value : DEFAULT_MUSIC_GAIN
      };
    }
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
