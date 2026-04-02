// components.js — UI rendering functions
// Exports: window.Components

const Components = (() => {

  function speakBtn(text, extraClass = '') {
    // Use data-text attribute to avoid JS injection via special chars in onclick strings
    const attrVal = text.replace(/"/g, '&quot;').replace(/\n/g, ' ').replace(/\r/g, '');
    return `<button class="speak-btn ${extraClass}" data-text="${attrVal}" onclick="event.stopPropagation();TTS.speak(this.dataset.text,this)" title="朗读">🔊</button>`;
  }

  function renderVocabCard(v, idx) {
    const colorClass = `vc-${idx % 4}`;
    const example = v.example ? `<div class="vc-example">${v.example}</div>` : '';
    const exText = v.example || '';
    return `
    <div class="vocab-card ${colorClass}" onclick="this.classList.toggle('open')">
      <div class="vc-top">
        <div class="vc-text">
          <div class="vc-en">${esc(v.en)}</div>
          <div class="vc-phonetic">${esc(v.phonetic || '')}</div>
          <div class="vc-zh">${esc(v.zh)}</div>
        </div>
        ${speakBtn(v.en)}
      </div>
      ${example}
    </div>`;
  }

  function renderVocabSection(vocabArr) {
    if (!vocabArr?.length) return '';
    const cards = vocabArr.map((v, i) => renderVocabCard(v, i)).join('');
    return `
    <div class="section">
      <div class="section-title">核心词汇 <span style="font-size:11px;font-weight:400;text-transform:none;color:var(--t3)">点击展开例句</span></div>
      <div class="vocab-grid">${cards}</div>
    </div>`;
  }

  function processKeyPhrases(text) {
    return esc(text).replace(/\*\*(.+?)\*\*/g, '<span class="key-phrase">$1</span>');
  }

  function renderDialogueLine(line, idx) {
    const isUser = line.role === 'user';
    const roleClass = isUser ? 'role-user' : 'role-other';
    const roleLabel = esc(line.role_label || (isUser ? 'You' : 'Other'));
    const enText = processKeyPhrases(line.en || '');
    const zhHint = line.zh ? `<div class="zh-hint">${esc(line.zh)}</div>` : '';
    return `
    <div class="d-line">
      <div class="d-role ${roleClass}">${roleLabel}</div>
      <div class="d-bubble">
        <div class="d-bubble-top">
          <div class="d-text">
            <div>${enText}</div>
            ${zhHint}
          </div>
          ${speakBtn(line.en || '')}
        </div>
      </div>
    </div>`;
  }

  function renderDialogueSection(dialogue, summary) {
    if (!dialogue?.lines?.length) return '';
    // Assign role labels from summary
    const lines = dialogue.lines.map(line => ({
      ...line,
      role_label: line.role === 'user'
        ? (summary?.user_role?.split('/')[0]?.trim() || 'You')
        : (summary?.counterpart?.split('/')[0]?.trim() || 'Other')
    }));
    const lineHtml = lines.map((l, i) => renderDialogueLine(l, i)).join('');
    return `
    <div class="dialogue-section">
      <div class="dialogue-title">💬 ${esc(dialogue.title || '场景对话')}</div>
      ${lineHtml}
    </div>`;
  }

  function renderDialoguesSection(dialogues, summary) {
    if (!dialogues?.length) return '';
    const sections = dialogues.map(d => renderDialogueSection(d, summary)).join('');
    return `
    <div class="section">
      <div class="section-title">场景对话</div>
      ${sections}
    </div>`;
  }

  function renderPhrasesSection(phrases) {
    if (!phrases?.length) return '';
    const items = phrases.map(p => `
    <div class="phrase-item" onclick="this.classList.toggle('show')">
      <div class="pi-text">
        <div class="pi-en">${esc(p.en)}</div>
        <div class="pi-zh">${esc(p.zh)}</div>
      </div>
      ${speakBtn(p.en)}
    </div>`).join('');
    return `
    <div class="section">
      <div class="section-title">实用句式 <span style="font-size:11px;font-weight:400;text-transform:none;color:var(--t3)">点击显示翻译</span></div>
      <div class="phrase-list">${items}</div>
    </div>`;
  }

  function renderPracticeSection(practice) {
    if (!practice) return '';
    const steps = (practice.steps || []).map((s, i) => `<li>${esc(s)}</li>`).join('');
    return `
    <div class="section">
      <div class="section-title">今日练习方案</div>
      <div class="practice-card">
        <h4>📋 今日练习</h4>
        <div class="duration">⏱ 建议时长：${esc(practice.duration || '40分钟')}</div>
        <ol>${steps}</ol>
      </div>
    </div>`;
  }

  function renderTipSection(tip) {
    if (!tip) return '';
    return `
    <div class="section">
      <div class="tip-card">
        <div class="tip-label">💡 文化 & 沟通提示</div>
        <p>${esc(tip)}</p>
      </div>
    </div>`;
  }

  function renderChecklist(items, dayKey) {
    if (!items?.length) return '';
    const checkItems = items.map((item, i) => {
      const key = `${dayKey}-${i}`;
      const done = (window.App?.getCheckState(key)) ? 'done' : '';
      return `
      <div class="check-item ${done}" onclick="App.toggleCheck('${key}', this)">
        <div class="check-box"></div>
        <div class="check-text">${esc(item)}</div>
      </div>`;
    }).join('');
    return `
    <div class="section">
      <div class="section-title">今日自检清单</div>
      <div class="checklist">${checkItems}</div>
    </div>`;
  }

  function renderDayPanel(dayData, summary) {
    const { day, title_zh, title_en, description, vocab, dialogues, phrases, practice, tip, checklist } = dayData;
    const dayKey = `day${day}`;

    return `
    <div class="day-panel-inner">
      <div class="day-header">
        <div class="day-badge">Day ${day}</div>
        <h2>${esc(title_zh || '')} <span style="font-size:16px;font-weight:400;color:var(--t2)">${esc(title_en || '')}</span></h2>
        <p>${esc(description || '')}</p>
      </div>

      <div class="card">
        ${renderVocabSection(vocab)}
      </div>

      <div class="card">
        ${renderDialoguesSection(dialogues, summary)}
      </div>

      <div class="card">
        ${renderPhrasesSection(phrases)}
      </div>

      <div class="card">
        ${renderPracticeSection(practice)}
        ${renderTipSection(tip)}
      </div>

      <div class="card">
        ${renderChecklist(checklist, dayKey)}
      </div>
    </div>`;
  }

  function renderCustomSection(data, summary) {
    const dialogueHtml = data.dialogue ? renderDialogueSection(data.dialogue, summary) : '';
    const phrasesHtml = (data.phrases || []).map(p => `
    <div class="phrase-item" onclick="this.classList.toggle('show')">
      <div class="pi-text">
        <div class="pi-en">${esc(p.en)}</div>
        <div class="pi-zh">${esc(p.zh)}</div>
      </div>
      ${speakBtn(p.en)}
    </div>`).join('');
    const tipHtml = data.tips ? `<div class="tip-card" style="margin-top:12px"><div class="tip-label">💡 提示</div><p>${esc(data.tips)}</p></div>` : '';

    return `
    <div class="gen-section">
      <span class="gen-tag">AI 生成</span>
      <div style="font-size:16px;font-weight:600;margin-bottom:14px">${esc(data.topic_zh || '自定义练习')}</div>
      ${dialogueHtml}
      ${phrasesHtml ? `<div class="phrase-list" style="margin-top:12px">${phrasesHtml}</div>` : ''}
      ${tipHtml}
    </div>`;
  }

  function esc(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  return { renderDayPanel, renderCustomSection, esc };
})();

window.Components = Components;
