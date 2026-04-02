// tts.js — TTS engine abstraction (Gemini / MiniMax / Browser)
// Exports: window.TTS

const TTS = (() => {
  let currentAudio = null;
  let currentBtn = null;
  let enginePref = 'auto'; // 'auto' | 'gemini' | 'minimax' | 'browser'
  let rate = 0.85;

  function getKeys() {
    return {
      gemini: localStorage.getItem('es_gemini_key') || '',
      minimax: localStorage.getItem('es_minimax_key') || ''
    };
  }

  // Resolve which engine to actually use (falls back if key missing)
  function resolveEngine() {
    const keys = getKeys();
    if (enginePref === 'auto' || enginePref === 'gemini' && !keys.gemini || enginePref === 'minimax' && !keys.minimax) {
      if (keys.gemini) return 'gemini';
      if (keys.minimax) return 'minimax';
      return 'browser';
    }
    return enginePref;
  }

  function cleanText(text) {
    return text
      .replace(/<[^>]+>/g, '')
      .replace(/\*\*/g, '')
      .replace(/[^\x00-\x7F\s.,!?;:'"()\-]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function setBtnState(btn, speaking) {
    if (!btn) return;
    btn.classList.toggle('speaking', speaking);
    btn.textContent = speaking ? '⏹' : '🔊';
  }

  function stopCurrent() {
    if (currentAudio) { currentAudio.pause(); currentAudio = null; }
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    if (currentBtn) { setBtnState(currentBtn, false); currentBtn = null; }
  }

  // PCM L16 → WAV header (Gemini returns raw PCM)
  function pcmToWav(pcmData, sampleRate = 24000) {
    const numChannels = 1, bitsPerSample = 16;
    const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
    const blockAlign = (numChannels * bitsPerSample) / 8;
    const dataSize = pcmData.byteLength;
    const buf = new ArrayBuffer(44 + dataSize);
    const v = new DataView(buf);
    const w = (off, s) => { for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + dataSize, true); w(8, 'WAVE');
    w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true);
    v.setUint16(22, numChannels, true); v.setUint32(24, sampleRate, true);
    v.setUint32(28, byteRate, true); v.setUint16(32, blockAlign, true);
    v.setUint16(34, bitsPerSample, true); w(36, 'data'); v.setUint32(40, dataSize, true);
    new Uint8Array(buf, 44).set(new Uint8Array(pcmData));
    return buf;
  }

  // ─── Gemini TTS ────────────────────────────────────────────────────────────
  async function speakGemini(text) {
    const key = getKeys().gemini;
    if (!key) throw new Error('NO_GEMINI_KEY');

    const body = {
      contents: [{ parts: [{ text: `Say the following in a clear, natural American English accent, at a pace suitable for language learners:\n\n${text}` }] }],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Orus' } } }
      }
    };

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent?key=${key}`,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
    );
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err?.error?.message || `HTTP ${res.status}`);
    }
    const data = await res.json();
    const part = data?.candidates?.[0]?.content?.parts?.[0]?.inlineData;
    if (!part?.data) throw new Error('No audio data');

    const raw = Uint8Array.from(atob(part.data), c => c.charCodeAt(0));
    const isWav = part.mimeType === 'audio/wav' || part.mimeType === 'audio/wave';
    const blob = isWav
      ? new Blob([raw], { type: 'audio/wav' })
      : new Blob([pcmToWav(raw.buffer)], { type: 'audio/wav' });
    return URL.createObjectURL(blob);
  }

  // ─── MiniMax TTS ───────────────────────────────────────────────────────────
  async function speakMinimax(text) {
    const key = getKeys().minimax;
    if (!key) throw new Error('NO_MINIMAX_KEY');

    const body = {
      model: 'speech-02-hd',
      text,
      voice_setting: { voice_id: 'English_expressive_narrator', speed: rate, vol: 1.0, pitch: 0 },
      audio_setting: { sample_rate: 32000, bitrate: 128000, format: 'mp3' }
    };

    const res = await fetch('https://api.minimax.io/v1/t2a_v2', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data?.base_resp?.status_code && data.base_resp.status_code !== 0) {
      throw new Error(data.base_resp.status_msg || 'MiniMax TTS error');
    }
    const hex = data?.data?.audio;
    if (!hex) throw new Error('No audio');

    const bytes = new Uint8Array(hex.match(/.{1,2}/g).map(b => parseInt(b, 16)));
    return URL.createObjectURL(new Blob([bytes], { type: 'audio/mp3' }));
  }

  // ─── Browser TTS ───────────────────────────────────────────────────────────
  function speakBrowser(text, onEnd) {
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'en-US';
    utter.rate = rate;
    const voices = window.speechSynthesis.getVoices();
    const voice = voices.find(v => v.lang === 'en-US' && /samantha|alex/i.test(v.name))
      || voices.find(v => v.lang === 'en-US')
      || voices.find(v => v.lang.startsWith('en'));
    if (voice) utter.voice = voice;
    utter.onend = onEnd;
    utter.onerror = onEnd;
    window.speechSynthesis.speak(utter);
  }

  // ─── Main speak ────────────────────────────────────────────────────────────
  async function speak(text, btn) {
    stopCurrent();
    const clean = cleanText(text);
    if (!clean) return;

    currentBtn = btn || null;
    if (currentBtn) setBtnState(currentBtn, true);

    const done = () => {
      if (currentBtn) setBtnState(currentBtn, false);
      currentBtn = null;
      currentAudio = null;
    };

    const fallback = () => {
      try { speakBrowser(clean, done); } catch { done(); }
    };

    const engine = resolveEngine();

    if (engine === 'browser') { fallback(); return; }

    try {
      const url = engine === 'gemini' ? await speakGemini(clean) : await speakMinimax(clean);
      const audio = new Audio(url);
      audio.playbackRate = rate;
      currentAudio = audio;
      audio.onended = () => { URL.revokeObjectURL(url); done(); };
      audio.onerror = () => { URL.revokeObjectURL(url); done(); };
      await audio.play();
    } catch (e) {
      console.warn('[TTS] failed, fallback to browser:', e.message);
      done();
      fallback();
    }
  }

  function setEngine(e) { enginePref = e; }
  function setRate(r) { rate = parseFloat(r); }
  function stop() { stopCurrent(); }
  function getResolvedEngine() { return resolveEngine(); }

  return { speak, setEngine, setRate, stop, getResolvedEngine };
})();

window.TTS = TTS;
