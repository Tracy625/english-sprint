// app.js — Main application logic
// Depends on: tts.js, ai.js, components.js

const App = (() => {
  // ─── State ───────────────────────────────────────────────────────────────
  const state = {
    apiKeys: { gemini: '', minimax: '' },
    ttsEngine: 'auto',
    ttsSpeed: 0.85,
    scenario: null,
    course: [],           // Array of day data objects
    chatHistory: [],
    checklist: {},
    generatedSections: [],
    currentTab: 'chat',
    generating: false,
    quickTopics: [],
    retryingDays: new Set()  // days currently being retried
  };

  // ─── Init ─────────────────────────────────────────────────────────────────
  function init() {
    loadState();
    applySettings();

    if (!state.apiKeys.gemini && !state.apiKeys.minimax) {
      showSetup();
    } else {
      showApp();
      if (state.course.length > 0) {
        renderAllDays();
        buildNav();
        switchTab(state.currentTab || 'd1');
        updateHeaderScenario();
      } else {
        switchTab('chat');
      }
    }
  }

  function loadState() {
    state.apiKeys.gemini = localStorage.getItem('es_gemini_key') || '';
    state.apiKeys.minimax = localStorage.getItem('es_minimax_key') || '';
    state.ttsEngine = localStorage.getItem('es_tts_engine') || 'auto';
    state.ttsSpeed = parseFloat(localStorage.getItem('es_tts_speed') || '0.85');
    state.checklist = JSON.parse(localStorage.getItem('es_checklist') || '{}');
    state.generatedSections = JSON.parse(localStorage.getItem('es_gen_sections') || '[]');
    state.currentTab = localStorage.getItem('es_current_tab') || 'chat';

    const savedScenario = localStorage.getItem('es_scenario');
    if (savedScenario) state.scenario = JSON.parse(savedScenario);

    const savedCourse = localStorage.getItem('es_course');
    if (savedCourse) state.course = JSON.parse(savedCourse);

    const savedChat = localStorage.getItem('es_chat');
    if (savedChat) state.chatHistory = JSON.parse(savedChat);

    const savedTopics = localStorage.getItem('es_quick_topics');
    if (savedTopics) state.quickTopics = JSON.parse(savedTopics);
  }

  function saveState() {
    localStorage.setItem('es_gemini_key', state.apiKeys.gemini);
    localStorage.setItem('es_minimax_key', state.apiKeys.minimax);
    localStorage.setItem('es_tts_engine', state.ttsEngine);
    localStorage.setItem('es_tts_speed', String(state.ttsSpeed));
    localStorage.setItem('es_checklist', JSON.stringify(state.checklist));
    localStorage.setItem('es_gen_sections', JSON.stringify(state.generatedSections));
    localStorage.setItem('es_current_tab', state.currentTab);
    if (state.scenario) localStorage.setItem('es_scenario', JSON.stringify(state.scenario));
    if (state.course.length) localStorage.setItem('es_course', JSON.stringify(state.course));
    if (state.chatHistory.length) localStorage.setItem('es_chat', JSON.stringify(state.chatHistory));
    if (state.quickTopics.length) localStorage.setItem('es_quick_topics', JSON.stringify(state.quickTopics));
  }

  function applySettings() {
    TTS.setEngine(state.ttsEngine);
    TTS.setRate(state.ttsSpeed);

    // Populate settings fields
    const fields = {
      'hdr-gemini-key': state.apiKeys.gemini,
      'hdr-minimax-key': state.apiKeys.minimax,
      'hdr-tts-engine': state.ttsEngine,
      'hdr-tts-speed': String(state.ttsSpeed)
    };
    Object.entries(fields).forEach(([id, val]) => {
      const el = document.getElementById(id);
      if (el) el.value = val;
    });
  }

  // ─── Setup Screen ─────────────────────────────────────────────────────────
  function showSetup() {
    document.getElementById('setup-screen').classList.remove('hidden');
    document.getElementById('app').classList.add('hidden');
  }

  function showApp() {
    document.getElementById('setup-screen').classList.add('hidden');
    document.getElementById('app').classList.remove('hidden');
  }

  function setupConfirm() {
    const geminiKey = document.getElementById('setup-gemini-key').value.trim();
    const minimaxKey = document.getElementById('setup-minimax-key').value.trim();
    if (!geminiKey && !minimaxKey) {
      toast('请至少输入一个 API Key');
      document.getElementById('setup-gemini-key').focus();
      return;
    }
    state.apiKeys.gemini = geminiKey;
    state.apiKeys.minimax = minimaxKey;
    saveState();
    applySettings();
    showApp();
    buildNav();
    switchTab('chat');
    // Trigger first AI message
    startChat();
  }

  // ─── Settings ─────────────────────────────────────────────────────────────
  function toggleSettings() {
    const drawer = document.getElementById('settings-drawer');
    drawer.classList.toggle('open');
  }

  function saveSettings() {
    state.apiKeys.gemini = document.getElementById('hdr-gemini-key').value.trim();
    state.apiKeys.minimax = document.getElementById('hdr-minimax-key').value.trim();
    saveState();
    applySettings();
    const msg = document.getElementById('s-saved-msg');
    msg.textContent = '已保存 ✓';
    setTimeout(() => msg.textContent = '', 2000);
  }

  function setTtsEngine(val) {
    state.ttsEngine = val;
    TTS.setEngine(val);
    saveState();
  }

  function setTtsSpeed(val) {
    state.ttsSpeed = parseFloat(val);
    TTS.setRate(state.ttsSpeed);
    saveState();
  }

  // ─── Error card HTML ──────────────────────────────────────────────────────
  function makeErrorCard(day, errMsg = '生成时遇到问题，请重试。') {
    return `<div class="day-panel-inner"><div class="error-card">
      <div class="error-icon">⚠️</div>
      <div class="error-title">Day ${day} 未生成</div>
      <div class="error-msg">${escapeHtml(errMsg)}</div>
      <button class="error-retry-btn" onclick="App.retryDay(${day})">重新生成 Day ${day}</button>
    </div></div>`;
  }

  // ─── Navigation ───────────────────────────────────────────────────────────
  function buildNav() {
    const sidebarDays = document.getElementById('sidebar-days');
    const bottomDays = document.getElementById('bottom-days');

    sidebarDays.innerHTML = '';
    bottomDays.innerHTML = '';

    // Always show Chat
    const chatNavItem = makeNavItem('chat', '💬', 'D0', '对话');
    sidebarDays.appendChild(chatNavItem);

    const chatBottomItem = makeBottomItem('chat', '💬', '对话');
    bottomDays.appendChild(chatBottomItem);

    // Day items
    for (let d = 1; d <= 7; d++) {
      const dayData = state.course[d - 1];
      const label = dayData ? (dayData.title_zh || `Day ${d}`) : `Day ${d}`;
      const shortLabel = label.length > 5 ? label.slice(0, 5) + '…' : label;
      const isGenerating = !dayData && state.generating;
      // Disable only while actively generating; failed days (not generating) stay clickable
      const disabled = isGenerating;

      const sItem = makeNavItem(`d${d}`, null, `D${d}`, shortLabel, disabled);
      if (isGenerating) sItem.classList.add('nav-generating');
      if (!dayData && !isGenerating) sItem.classList.add('nav-failed'); // red dot for failed
      sidebarDays.appendChild(sItem);

      const bItem = makeBottomItem(`d${d}`, `D${d}`, shortLabel);
      if (!dayData && !isGenerating) bItem.classList.add('bottom-failed');
      bottomDays.appendChild(bItem);
    }
  }

  function makeNavItem(tabId, icon, day, label, disabled = false) {
    const btn = document.createElement('button');
    btn.className = 'nav-item' + (disabled ? ' nav-disabled' : '');
    btn.id = `nav-${tabId}`;
    btn.disabled = disabled;
    btn.style.opacity = disabled ? '0.35' : '1';
    btn.onclick = () => !disabled && switchTab(tabId);
    btn.innerHTML = icon
      ? `<span class="nav-icon">${icon}</span><span class="nav-label">${label}</span>`
      : `<span class="nav-day">${day}</span><span class="nav-label">${label}</span>`;
    return btn;
  }

  function makeBottomItem(tabId, icon, label) {
    const btn = document.createElement('button');
    btn.className = 'bottom-item';
    btn.id = `bottom-${tabId}`;
    btn.onclick = () => switchTab(tabId);
    btn.innerHTML = `<span>${icon}</span><span>${label}</span>`;
    return btn;
  }

  function switchTab(tabId) {
    TTS.stop();
    state.currentTab = tabId;
    localStorage.setItem('es_current_tab', tabId);

    // Deactivate all panels
    document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
    document.querySelectorAll('.bottom-item').forEach(n => n.classList.remove('active'));

    // For day tabs: ensure panel exists (handles reload + failed days)
    const dayMatch = tabId.match(/^d(\d+)$/);
    if (dayMatch) {
      const day = parseInt(dayMatch[1]);
      let panel = document.getElementById(`panel-${tabId}`);
      if (!panel) {
        panel = document.createElement('div');
        panel.className = 'panel';
        panel.id = `panel-${tabId}`;
        document.getElementById('day-panels').appendChild(panel);
      }
      // Show error card only if no data AND not currently generating/retrying
      if (!state.course[day - 1] && !state.generating && !state.retryingDays.has(day)) {
        panel.innerHTML = makeErrorCard(day);
      }
    }

    // Activate target
    const panel = document.getElementById(`panel-${tabId}`);
    if (panel) panel.classList.add('active');

    const navItem = document.getElementById(`nav-${tabId}`);
    if (navItem) navItem.classList.add('active');

    const bottomItem = document.getElementById(`bottom-${tabId}`);
    if (bottomItem) bottomItem.classList.add('active');

    // Scroll content to top
    document.getElementById('content-area').scrollTop = 0;
  }

  // ─── Chat ─────────────────────────────────────────────────────────────────
  function startChat() {
    // Hide intro if we already have chat history
    if (state.chatHistory.length === 0) {
      addAiMessage('你好！我是你的英语训练教练 👋\n\n请描述你即将面对的英语场景，比如：和大学教授讨论合作、参加产品路演、面试外企 CTO 岗位...\n\n用中文告诉我就好。');
    } else {
      // Re-render existing chat
      const msgs = document.getElementById('chat-messages');
      msgs.innerHTML = '';
      state.chatHistory.forEach(m => {
        if (m.role === 'ai') renderAiMsg(m.text);
        else renderUserMsg(m.text);
      });
      msgs.scrollTop = msgs.scrollHeight;
    }
  }

  function chatKeydown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendChat();
    }
  }

  async function sendChat() {
    const input = document.getElementById('chat-input');
    const text = input.value.trim();
    if (!text) return;
    if (!state.apiKeys.gemini && !state.apiKeys.minimax) { toast('请先在设置中配置 API Key'); return; }

    input.value = '';
    input.style.height = 'auto';

    renderUserMsg(text);
    state.chatHistory.push({ role: 'user', text });

    const sendBtn = document.getElementById('chat-send-btn');
    sendBtn.disabled = true;
    input.disabled = true;

    showThinking();

    try {
      const result = await AI.chat(state.chatHistory);
      hideThinking();

      if (result.ready) {
        state.scenario = result.summary;
        saveState();
        const scenarioText = `完美！我已经了解了你的场景：\n\n📋 **${result.summary.scenario}**\n\n现在我来为你生成专属的 7 天突击训练计划...`;
        addAiMessage(scenarioText);
        updateHeaderScenario();
        // Start generation
        setTimeout(() => generateCourse(), 800);
      } else {
        addAiMessage(result.text);
        state.chatHistory.push({ role: 'ai', text: result.text });
        saveState();
      }
    } catch (e) {
      hideThinking();
      const errMsg = formatError(e);
      addAiMessage(`⚠️ ${errMsg}`);
    }

    sendBtn.disabled = false;
    input.disabled = false;
    input.focus();
  }

  function renderUserMsg(text) {
    const msgs = document.getElementById('chat-messages');
    const el = document.createElement('div');
    el.className = 'chat-msg user';
    el.innerHTML = `
      <div class="msg-avatar user">我</div>
      <div class="msg-bubble">${escapeHtml(text)}</div>`;
    msgs.appendChild(el);
    hideIntro();
    msgs.scrollTop = msgs.scrollHeight;
  }

  function renderAiMsg(text) {
    const msgs = document.getElementById('chat-messages');
    const el = document.createElement('div');
    el.className = 'chat-msg ai';
    el.innerHTML = `
      <div class="msg-avatar ai">AI</div>
      <div class="msg-bubble">${formatChatText(text)}</div>`;
    msgs.appendChild(el);
    msgs.scrollTop = msgs.scrollHeight;
  }

  function addAiMessage(text) {
    renderAiMsg(text);
    // Don't push to history — used for system messages
  }

  function showThinking() {
    const msgs = document.getElementById('chat-messages');
    const el = document.createElement('div');
    el.className = 'chat-msg ai';
    el.id = 'thinking-bubble';
    el.innerHTML = `
      <div class="msg-avatar ai">AI</div>
      <div class="msg-bubble">
        <div class="chat-thinking">
          <span></span><span></span><span></span>
        </div>
      </div>`;
    msgs.appendChild(el);
    msgs.scrollTop = msgs.scrollHeight;
  }

  function hideThinking() {
    const el = document.getElementById('thinking-bubble');
    if (el) el.remove();
  }

  function hideIntro() {
    const intro = document.querySelector('.chat-intro');
    if (intro) intro.style.display = 'none';
  }

  function formatChatText(text) {
    return escapeHtml(text)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\n/g, '<br>');
  }

  // ─── Course Generation ────────────────────────────────────────────────────
  async function generateCourse() {
    if (!state.scenario) return;
    state.generating = true;
    state.course = [];

    // Clear existing day panels
    document.getElementById('day-panels').innerHTML = '';

    // Build nav with disabled items
    buildNav();
    switchTab('chat');

    // Show overlay
    const overlay = document.getElementById('gen-overlay');
    overlay.classList.remove('hidden');

    for (let day = 1; day <= 7; day++) {
      updateProgress(day, 7);

      // Create placeholder panel
      createDayPlaceholder(day);
      buildNav(); // Rebuild to show loading indicator

      try {
        const dayData = await AI.generateDay(day, state.scenario);
        state.course[day - 1] = dayData;
        saveState();

        // Replace placeholder with real content
        renderDay(day, dayData);
        buildNav();

        // Switch to first day when it's ready
        if (day === 1) {
          overlay.classList.add('hidden');
          switchTab('d1');
        }
      } catch (e) {
        console.error(`Day ${day} generation failed:`, e);
        const errPanel = document.getElementById(`panel-d${day}`) || (() => {
          const p = document.createElement('div');
          p.className = 'panel'; p.id = `panel-d${day}`;
          document.getElementById('day-panels').appendChild(p);
          return p;
        })();
        errPanel.innerHTML = makeErrorCard(day, formatError(e));
      }
    }

    state.generating = false;
    overlay.classList.add('hidden');
    buildNav();

    // Generate quick topics for AI tab
    generateQuickTopics();

    // Render any saved generated sections
    renderSavedGenSections();
  }

  function updateProgress(current, total) {
    const pct = ((current - 1) / total) * 100;
    document.getElementById('gen-progress-fill').style.width = pct + '%';
    document.getElementById('gen-progress-text').textContent = `正在生成 Day ${current} / ${total}...`;
  }

  function createDayPlaceholder(day) {
    let panel = document.getElementById(`panel-d${day}`);
    if (!panel) {
      panel = document.createElement('div');
      panel.className = 'panel';
      panel.id = `panel-d${day}`;
      document.getElementById('day-panels').appendChild(panel);
    }
    panel.innerHTML = `
    <div class="day-panel-inner">
      <div class="skeleton" style="height:28px;width:100px;margin-bottom:12px"></div>
      <div class="skeleton" style="height:36px;width:60%;margin-bottom:8px"></div>
      <div class="skeleton" style="height:20px;width:80%;margin-bottom:24px"></div>
      <div class="card"><div class="skeleton" style="height:160px"></div></div>
      <div class="card"><div class="skeleton" style="height:200px"></div></div>
    </div>`;
  }

  function renderDay(day, dayData) {
    let panel = document.getElementById(`panel-d${day}`);
    if (!panel) {
      panel = document.createElement('div');
      panel.className = 'panel';
      panel.id = `panel-d${day}`;
      document.getElementById('day-panels').appendChild(panel);
    }
    panel.innerHTML = Components.renderDayPanel(dayData, state.scenario);
  }

  function renderAllDays() {
    document.getElementById('day-panels').innerHTML = '';
    state.course.forEach((dayData, i) => {
      if (dayData) renderDay(i + 1, dayData);
    });
  }

  async function retryDay(day) {
    if (!state.scenario) return;
    if (state.retryingDays.has(day)) return; // already in progress
    state.retryingDays.add(day);

    // Ensure panel exists and show spinner
    let panel = document.getElementById(`panel-d${day}`);
    if (!panel) {
      panel = document.createElement('div');
      panel.className = 'panel';
      panel.id = `panel-d${day}`;
      document.getElementById('day-panels').appendChild(panel);
    }
    panel.innerHTML = `<div class="day-panel-inner"><div class="error-card"><div class="gen-spinner" style="margin:0 auto 12px"></div><div class="error-title">正在重新生成 Day ${day}...</div></div></div>`;
    // If user is on this tab, keep it visible
    if (state.currentTab === `d${day}`) panel.classList.add('active');

    try {
      const dayData = await AI.generateDay(day, state.scenario);
      state.course[day - 1] = dayData;
      saveState();
      renderDay(day, dayData);
      buildNav();
      // Re-activate panel if user is still on this tab
      if (state.currentTab === `d${day}`) {
        document.getElementById(`panel-d${day}`)?.classList.add('active');
      }
      toast(`Day ${day} 生成成功 ✓`);
    } catch (e) {
      const p = document.getElementById(`panel-d${day}`);
      if (p) p.innerHTML = makeErrorCard(day, formatError(e));
      toast(`生成失败：${formatError(e)}`);
    } finally {
      state.retryingDays.delete(day);
    }
  }

  // ─── Checklist ────────────────────────────────────────────────────────────
  function toggleCheck(key, el) {
    const isDone = el.classList.toggle('done');
    state.checklist[key] = isDone;
    saveState();
  }

  function getCheckState(key) {
    return !!state.checklist[key];
  }

  // ─── AI Custom Tab ────────────────────────────────────────────────────────
  async function generateQuickTopics() {
    if (!state.scenario || state.quickTopics.length > 0) {
      renderQuickTopics(state.quickTopics);
      return;
    }
    try {
      const topics = await AI.generateQuickTopics(state.scenario);
      state.quickTopics = topics;
      saveState();
      renderQuickTopics(topics);
    } catch (e) {
      console.warn('Quick topics generation failed:', e);
    }
  }

  function renderQuickTopics(topics) {
    const container = document.getElementById('ai-quick-topics');
    if (!topics?.length) return;
    container.innerHTML = topics.map(t =>
      `<button class="quick-topic-btn" data-topic="${t.replace(/"/g, '&quot;')}" onclick="App.useQuickTopic(this.dataset.topic)">${Components.esc(t)}</button>`
    ).join('');
  }

  function useQuickTopic(topic) {
    document.getElementById('ai-gen-input').value = topic;
  }

  async function generateCustom() {
    const input = document.getElementById('ai-gen-input');
    const topic = input.value.trim();
    if (!topic) { toast('请输入话题'); return; }
    if (!state.scenario) { toast('请先完成场景设置'); return; }

    const btn = document.getElementById('ai-gen-btn');
    btn.disabled = true;
    btn.textContent = '生成中...';

    const results = document.getElementById('ai-gen-results');
    const loadingEl = document.createElement('div');
    loadingEl.className = 'ai-loading';
    loadingEl.innerHTML = `<span class="spinner"></span>正在生成 "${topic}" 相关练习...`;
    results.prepend(loadingEl);

    try {
      const data = await AI.generateCustomDialogue(topic, state.scenario);
      loadingEl.remove();
      state.generatedSections.unshift({ topic, data });
      if (state.generatedSections.length > 20) state.generatedSections.pop();
      saveState();

      const section = document.createElement('div');
      section.innerHTML = Components.renderCustomSection(data, state.scenario);
      results.prepend(section.firstElementChild);
      input.value = '';
    } catch (e) {
      loadingEl.remove();
      toast(`生成失败：${formatError(e)}`);
    }

    btn.disabled = false;
    btn.textContent = '生成';
  }

  function renderSavedGenSections() {
    if (!state.generatedSections.length) return;
    const results = document.getElementById('ai-gen-results');
    state.generatedSections.forEach(({ data }) => {
      const div = document.createElement('div');
      div.innerHTML = Components.renderCustomSection(data, state.scenario);
      results.appendChild(div.firstElementChild);
    });
  }

  // ─── New Course ───────────────────────────────────────────────────────────
  function confirmNew() {
    if (confirm('确定要开始新的场景训练吗？当前课程将被清空。')) {
      clearCourse();
    }
  }

  function clearAllData() {
    if (confirm('确定要清空所有本地数据吗？\n\n包括：API Key、课程内容、对话记录、设置。\n\n清空后需要重新配置。')) {
      localStorage.clear();
      location.reload();
    }
  }

  function clearCourse() {
    state.scenario = null;
    state.course = [];
    state.chatHistory = [];
    state.generatedSections = [];
    state.quickTopics = [];
    state.generating = false;

    localStorage.removeItem('es_scenario');
    localStorage.removeItem('es_course');
    localStorage.removeItem('es_chat');
    localStorage.removeItem('es_gen_sections');
    localStorage.removeItem('es_quick_topics');
    localStorage.setItem('es_current_tab', 'chat');

    document.getElementById('day-panels').innerHTML = '';
    document.getElementById('chat-messages').innerHTML = '';
    document.getElementById('ai-gen-results').innerHTML = '';
    document.getElementById('ai-quick-topics').innerHTML = '';
    document.getElementById('header-scenario').textContent = '';

    buildNav();
    switchTab('chat');

    // Show intro again
    const intro = document.querySelector('.chat-intro');
    if (intro) intro.style.display = '';

    startChat();
  }

  // ─── Header ───────────────────────────────────────────────────────────────
  function updateHeaderScenario() {
    const el = document.getElementById('header-scenario');
    if (state.scenario?.scenario) {
      el.textContent = state.scenario.scenario;
    }
  }

  // ─── Helpers ─────────────────────────────────────────────────────────────
  function formatError(e) {
    const msg = e.message || String(e);
    if (msg === 'NO_KEY' || msg === 'NO_GEMINI_KEY' || msg === 'NO_MINIMAX_KEY') return '请先配置 API Key（Gemini 或 MiniMax 二选一）';
    if (msg === 'INVALID_KEY') return 'API Key 无效，请在设置中重新输入';
    if (msg === 'QUOTA_EXCEEDED') return 'API 配额不足，请稍后再试';
    if (msg.includes('fetch') || msg.includes('network')) return '网络连接失败，请检查网络';
    return msg.slice(0, 80);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  let toastTimer;
  function toast(msg, duration = 2500) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), duration);
  }

  // ─── Global helper ────────────────────────────────────────────────────────
  window.toggleVis = (id) => {
    const el = document.getElementById(id);
    if (el) el.type = el.type === 'password' ? 'text' : 'password';
  };

  // ─── DOMContentLoaded ─────────────────────────────────────────────────────
  document.addEventListener('DOMContentLoaded', () => {
    init();

    // Auto-resize textarea
    document.getElementById('chat-input').addEventListener('input', function () {
      this.style.height = 'auto';
      this.style.height = Math.min(this.scrollHeight, 120) + 'px';
    });

    // Close settings on outside click
    document.addEventListener('click', (e) => {
      const drawer = document.getElementById('settings-drawer');
      const btn = document.querySelector('.header-btn');
      if (drawer.classList.contains('open') && !drawer.contains(e.target) && !btn.contains(e.target)) {
        drawer.classList.remove('open');
      }
    });

    // If we have a scenario but no course, restart chat
    const hasKey = state.apiKeys.gemini || state.apiKeys.minimax;
    if (hasKey && state.chatHistory.length > 0 && state.course.length === 0) {
      buildNav();
      startChat();
    } else if (hasKey && state.chatHistory.length === 0 && !state.scenario) {
      buildNav();
      switchTab('chat');
      startChat();
    }
  });

  return {
    setupConfirm,
    toggleSettings,
    saveSettings,
    setTtsEngine,
    setTtsSpeed,
    sendChat,
    chatKeydown,
    switchTab,
    toggleCheck,
    getCheckState,
    generateCustom,
    useQuickTopic,
    confirmNew,
    clearAllData,
    retryDay,
    toast
  };
})();

window.App = App;
