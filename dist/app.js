(async () => {
  const { tasks, archive } = window.KOLMOGGOROV_DATA;
  const { KOLMOGGOROV_I18N: messages, KOLMOGGOROV_TOPICS_EN: englishTopics } = window;
  const englishTasks = window.KOLMOGGOROV_ENGLISH_TASKS || {};
  const languageKey = 'kolmoggorov-language';
  const savedLanguage = localStorage.getItem(languageKey);
  const preferredLanguage = navigator.language.toLowerCase().split('-')[0];
  const initialLanguage = Object.hasOwn(messages, savedLanguage) ? savedLanguage : (preferredLanguage === 'ru' ? 'ru' : 'en');
  let language = 'ru';
  let ui = messages.ru;

  let studyData = {
    default: { hint: 'to be done', solution: 'to be done', answer: 'to be done', analysis: { keyIdeas: ['to be done'], alternativeApproaches: [], pitfalls: [], difficultyRationale: 'to be done' } },
    tasks: {}
  };
  try {
    const response = await fetch('solutions-data.json?v=latex-1');
    if (response.ok) studyData = await response.json();
  } catch {}
  tasks.forEach(task => {
    const details = studyData.tasks?.[task.id] || {};
    task.hint = details.hint || studyData.default.hint;
    task.solution = details.solution || studyData.default.solution;
    task.answer = details.answer || studyData.default.answer;
    task.solutionAnalysis = details.analysis || studyData.default.analysis;
    task.officialSolution = details.officialSolution || null;
    task.topics = Array.isArray(details.topics) && details.topics.length ? details.topics : [task.topic];
    if (details.difficulty) task.difficulty = details.difficulty;
  });
  const PAGE_SIZE = 12;
  const difficultyRanks = { easy: 1, medium: 2, hard: 3, medal: 4 };
  const months = { апреля: 3, октября: 9, апрель: 3 };
  function localizedDate(date) {
    if (language === 'ru') return date;
    const parts = date.split(' ');
    const [day, month, year] = parts.length === 3 ? parts : [1, ...parts];
    if (!(month in months)) return date;
    const format = new Intl.DateTimeFormat('en', {
      day: parts.length === 3 ? 'numeric' : undefined,
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC'
    });
    return format.format(new Date(Date.UTC(year, months[month], day)));
  }
  const savedState = JSON.parse(localStorage.getItem('kolmoggorov-state-v1') || '{}');
  const state = {
    solved: new Set(savedState.solved || []),
    saved: new Set(savedState.saved || []),
    notes: savedState.notes || {},
    page: 1,
    query: '', difficulty: 'all', topics: new Set(), year: 'all', status: 'all', sort: 'year-desc'
  };
  let currentTask = null;
  let toastTimeout;

  const $ = selector => document.querySelector(selector);
  const $$ = selector => [...document.querySelectorAll(selector)];
  const escapeHTML = value => String(value).replace(/[&<>'"]/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[char]));
  const saveState = () => localStorage.setItem('kolmoggorov-state-v1', JSON.stringify({ solved:[...state.solved], saved:[...state.saved], notes:state.notes }));
  const showToast = message => { const toast=$('#toast'); toast.textContent=message; toast.classList.add('visible'); clearTimeout(toastTimeout); toastTimeout=setTimeout(()=>toast.classList.remove('visible'),1800); };
  const typeset = root => { if (window.MathJax?.typesetPromise) window.MathJax.typesetPromise([root]).catch(()=>{}); };
  const clearTypeset = root => { if (window.MathJax?.typesetClear) window.MathJax.typesetClear([root]); };
  const excerptText = text => text.replace(/\\\[([\s\S]*?)\\\]/g, (_, math) => `\\(${math.trim()}\\)`).replace(/\s+/g, ' ').trim();
  const taskNumber = task => `${task.year}.${task.displayNumber || task.number}`;
  const taskTopics = task => task.topics?.length ? task.topics : [task.topic];
  const topicLabel = topic => (language === 'en' ? englishTopics[topic] : topic) || topic;
  const translatedText = (task, field) => language === 'en' ? englishTasks[task.id]?.[field] : undefined;
  const taskText = (task, field) => translatedText(task, field) ?? (field === 'text' && language === 'en' ? ui.unavailableStatement : task[field]);
  const isOriginal = (task, field) => language === 'en' && !translatedText(task, field);
  const hasStudyText = text => !!text?.trim() && text.trim().toLowerCase() !== 'to be done';

  const staticTranslations = ['textContent', 'aria-label', 'placeholder'].flatMap(attribute => {
    const dataAttribute = attribute === 'textContent' ? 'data-en' : `data-en-${attribute}`;
    return $$('[' + dataAttribute + ']').map(element => ({
      element, attribute,
      ru: attribute === 'textContent' ? element.textContent : element.getAttribute(attribute),
      en: element.getAttribute(dataAttribute)
    }));
  });

  function applyLanguage(next, persist = false) {
    if (persist) localStorage.setItem(languageKey, next);
    $('#language-select').value = next;
    language = next;
    ui = messages[language];
    document.documentElement.lang = language;
    $('meta[name="description"]').content = ui.description;
    staticTranslations.forEach(({ element, attribute, ...translations }) => {
      if (attribute === 'textContent') element.textContent = translations[language];
      else element.setAttribute(attribute, translations[language]);
    });
    $$('.legend [data-difficulty]').forEach(button => {
      const key = button.dataset.difficulty;
      const [label, level] = ui.difficulty[key];
      $(`#difficulty-filter option[value="${key}"]`).textContent = label;
      button.querySelector('strong').textContent = label;
      const description = button.querySelector('small');
      description.textContent = level || '';
      description.hidden = !level;
    });
    $('#toast').classList.remove('visible');
    updateThemeLabel();
    renderTopicOptions();
    updateTopicPicker();
    renderArchive();
    render();
    updateTimer();
    if (currentTask && $('#problem-dialog').open) openTask(currentTask);
  }

  const themeToggle = $('#theme-toggle');
  const themeColor = $('meta[name="theme-color"]');
  const systemTheme = matchMedia('(prefers-color-scheme: dark)');
  const hasSavedTheme = localStorage.getItem('kolmoggorov-theme') !== null;
  function applyTheme(theme, persist = true) {
    const isDark = theme === 'dark';
    document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
    document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
    themeColor?.setAttribute('content', isDark ? '#101619' : '#f2efe7');
    themeToggle.setAttribute('aria-pressed', String(isDark));
    updateThemeLabel();
    if (persist) localStorage.setItem('kolmoggorov-theme', isDark ? 'dark' : 'light');
  }
  function updateThemeLabel() {
    const label = document.documentElement.dataset.theme === 'dark' ? ui.lightTheme : ui.darkTheme;
    themeToggle.setAttribute('aria-label', label);
    themeToggle.title = label;
  }
  applyTheme(document.documentElement.dataset.theme || (systemTheme.matches ? 'dark' : 'light'), false);
  themeToggle.addEventListener('click', () => {
    const nextTheme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    applyTheme(nextTheme);
    showToast(nextTheme === 'dark' ? ui.darkEnabled : ui.lightEnabled);
  });
  if (!hasSavedTheme) systemTheme.addEventListener?.('change', event => {
    if (localStorage.getItem('kolmoggorov-theme') === null) applyTheme(event.matches ? 'dark' : 'light', false);
  });

  function switchView(view, updateHash = true) {
    $$('.nav-link').forEach(item => item.classList.toggle('active', item.dataset.view === view));
    $$('.view').forEach(item => item.classList.toggle('active', item.id === `${view}-view`));
    if (updateHash && !location.hash.startsWith('#task=')) history.replaceState(null, '', `#${view}`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  $$('.nav-link').forEach(button => button.addEventListener('click', () => switchView(button.dataset.view)));
  $('.brand').addEventListener('click', event => { event.preventDefault(); switchView('problems'); });

  function renderTopicOptions() {
    const topicCounts = new Map();
    tasks.forEach(task => taskTopics(task).forEach(topic => topicCounts.set(topic, (topicCounts.get(topic) || 0) + 1)));
    const topics = [...topicCounts.keys()].sort((a, b) => topicLabel(a).localeCompare(topicLabel(b), language));
    $('#topic-options').innerHTML = topics.map(topic => `<label class="topic-option"><input type="checkbox" value="${escapeHTML(topic)}"><span>${escapeHTML(topicLabel(topic))}</span><small>${topicCounts.get(topic)}</small></label>`).join('');
    $$('#topic-options input').forEach(input => input.addEventListener('change', () => {
      input.checked ? state.topics.add(input.value) : state.topics.delete(input.value);
      state.page = 1; updateTopicPicker(); render();
    }));
  }

  function populateFilters() {
    [...new Set(tasks.map(task => task.year))].sort((a,b)=>b-a).forEach(year => $('#year-filter').add(new Option(year,year)));
    $('#task-count-hero').textContent = tasks.length;
  }

  function updateTopicPicker() {
    const count = state.topics.size;
    $('#topic-picker-label').textContent = count === 0 ? ui.allTopics : count === 1 ? topicLabel([...state.topics][0]) : ui.selectedTopics(count);
    $('#topic-picker-toggle').classList.toggle('has-selection', count > 0);
    $$('#topic-options input').forEach(input => { input.checked = state.topics.has(input.value); });
  }

  function filteredTasks() {
    const query = state.query.trim().toLocaleLowerCase(language);
    const list = tasks.filter(task => {
      if (query) {
        const topics = taskTopics(task);
        const searchable = [taskNumber(task), task.text, englishTasks[task.id]?.text, ...topics, ...topics.map(topic => englishTopics[topic])];
        if (!searchable.some(value => value?.toLocaleLowerCase(language).includes(query))) return false;
      }
      if (state.difficulty !== 'all' && task.difficulty !== state.difficulty) return false;
      if (state.topics.size && !taskTopics(task).some(topic => state.topics.has(topic))) return false;
      if (state.year !== 'all' && String(task.year) !== state.year) return false;
      if (state.status === 'solved' && !state.solved.has(task.id)) return false;
      if (state.status === 'unsolved' && state.solved.has(task.id)) return false;
      if (state.status === 'saved' && !state.saved.has(task.id)) return false;
      return true;
    });
    return list.sort((a,b) => {
      if (state.sort === 'year-asc') return a.year-b.year || a.number-b.number;
      if (state.sort === 'difficulty-asc') return difficultyRanks[a.difficulty]-difficultyRanks[b.difficulty] || b.year-a.year;
      if (state.sort === 'difficulty-desc') return difficultyRanks[b.difficulty]-difficultyRanks[a.difficulty] || b.year-a.year;
      return b.year-a.year || a.number-b.number;
    });
  }

  function taskCard(task) {
    const [difficulty, level] = ui.difficulty[task.difficulty];
    const solved = state.solved.has(task.id);
    const saved = state.saved.has(task.id);
    const topics = taskTopics(task).map(topicLabel);
    const summary = `${topics[0]}${topics.length > 1 ? ` +${topics.length-1}` : ''}`;
    return `<article class="problem-card ${solved?'solved':''}" data-id="${task.id}">
      <div class="card-meta"><span>${ui.numberSign}${taskNumber(task)}</span><span class="pill ${task.difficulty}"${level ? ` title="${level}"` : ''}>${difficulty}</span></div>
      <h2>${ui.taskTitle(taskNumber(task))}</h2><p class="excerpt">${escapeHTML(excerptText(taskText(task, 'text')))}</p>
      <div class="tags"><span class="topic-summary" title="${escapeHTML(topics.join(' · '))}">${escapeHTML(summary)}</span><button class="save-button ${saved?'active':''}" aria-label="${saved ? ui.removeSaved : ui.save}" title="${ui.favorites}" aria-pressed="${saved}">${saved?'◆':'◇'}</button></div>
      <footer><button class="open-problem">${ui.openTask}</button><label class="solved-check"><input type="checkbox" ${solved?'checked':''}> ${ui.solved}</label></footer>
    </article>`;
  }

  function render() {
    const list = filteredTasks();
    const pages = Math.max(1, Math.ceil(list.length/PAGE_SIZE));
    state.page = Math.min(state.page,pages);
    const start = (state.page-1)*PAGE_SIZE;
    const cards = $('#problem-cards'); clearTypeset(cards);
    cards.innerHTML = list.slice(start,start+PAGE_SIZE).map(taskCard).join('');
    $('#results-count').textContent = ui.results(list.length);
    $('#page-label').textContent = list.length ? ui.page(state.page, pages) : '';
    $('#empty-state').hidden = list.length !== 0;
    $('#pagination').hidden = list.length === 0;
    renderPagination(pages);
    bindCards();
    updateProgress();
    typeset(cards);
  }

  function renderPagination(pages) {
    const items = [];
    items.push(`<button data-page="${state.page-1}" ${state.page===1?'disabled':''} aria-label="${ui.prevPage}">←</button>`);
    let last=0;
    for(let page=1;page<=pages;page++){
      if(page===1 || page===pages || Math.abs(page-state.page)<=1){
        if(last && page-last>1) items.push('<span>…</span>');
        items.push(`<button data-page="${page}" class="${page===state.page?'active':''}" ${page===state.page?'aria-current="page"':''}>${page}</button>`); last=page;
      }
    }
    items.push(`<button data-page="${state.page+1}" ${state.page===pages?'disabled':''} aria-label="${ui.nextPage}">→</button>`);
    $('#pagination').innerHTML=items.join('');
    $$('#pagination button:not([disabled])').forEach(button=>button.addEventListener('click',()=>{state.page=Number(button.dataset.page);render();$('.results-line').scrollIntoView({behavior:'smooth',block:'start'});}));
  }

  function bindCards() {
    $$('.problem-card').forEach(card => {
      const task = tasks.find(item=>item.id===card.dataset.id);
      card.querySelector('.open-problem').addEventListener('click',()=>openTask(task));
      card.querySelector('.excerpt').addEventListener('dblclick',()=>openTask(task));
      card.querySelector('.solved-check input').addEventListener('change',event=>{toggleSolved(task.id,event.target.checked);render();});
      card.querySelector('.save-button').addEventListener('click',()=>{toggleSaved(task.id);render();});
    });
  }

  function toggleSolved(id, value = !state.solved.has(id)) {
    value ? state.solved.add(id) : state.solved.delete(id); saveState(); showToast(value ? ui.markedSolved : ui.unmarkedSolved);
  }
  function toggleSaved(id) { state.saved.has(id)?state.saved.delete(id):state.saved.add(id); saveState(); showToast(state.saved.has(id) ? ui.addedSaved : ui.removedSaved); }

  function updateProgress() {
    $('#progress-label').textContent=ui.progress(state.solved.size, tasks.length);
    $('#progress-bar').style.width=`${Math.min(100,state.solved.size/tasks.length*100)}%`;
  }

  function renderContent(task, field, className) {
    if (!hasStudyText(taskText(task, field))) return `<div class="${className}">${ui.unavailable}</div>`;
    const content = escapeHTML(taskText(task, field));
    if (field === 'text' || !isOriginal(task, field)) return `<div class="${className}">${content}</div>`;
    return `<span class="original-language">${ui.russianOriginal}</span><div class="${className}" lang="ru">${content}</div>`;
  }

  function updateDialogActions(task) {
    const solved = state.solved.has(task.id);
    const saved = state.saved.has(task.id);
    const solvedButton = $('.dialog-solved');
    const saveButton = $('.dialog-save');
    solvedButton.textContent = solved ? `✓ ${ui.solved}` : ui.markSolved;
    solvedButton.classList.toggle('active', solved);
    solvedButton.setAttribute('aria-pressed', String(solved));
    saveButton.textContent = saved ? `◆ ${ui.saved}` : `◇ ${ui.bookmark}`;
    saveButton.setAttribute('aria-pressed', String(saved));
  }

  function openTask(task) {
    currentTask = task;
    const [difficulty] = ui.difficulty[task.difficulty];
    const topics = taskTopics(task).map(topicLabel);
    const hintTbd = !hasStudyText(taskText(task, 'hint'));
    const solutionTbd = !hasStudyText(taskText(task, 'solution'));
    const official = task.officialSolution;
    const officialUrl = official ? `${official.pdf}#page=${official.page}` : '';
    const answerReady = hasStudyText(taskText(task, 'answer'));
    const number = taskNumber(task);
    const caption = ui.figureCaptions?.[task.id];
    const content = $('#dialog-content');
    clearTypeset(content);
    content.innerHTML = `<div class="dialog-inner">
      <div class="dialog-kicker"><span>${localizedDate(task.date)} · ${ui.numberSign}${number}</span><span class="pill ${task.difficulty}">${difficulty}</span><span class="dialog-topics">${topics.map(topic => `<span>${escapeHTML(topic)}</span>`).join('')}</span></div>
      <h2 id="problem-title">${ui.taskTitle(number)}</h2><section class="problem-text" aria-label="${ui.statement}">${renderContent(task, 'text', 'problem-copy')}${task.image ? `<figure class="problem-figure"><img src="${task.image}" alt="${ui.figure(number)}">${caption ? `<figcaption>${caption}</figcaption>` : ''}</figure>` : ''}</section>
      <div class="learning-tabs" role="group" aria-label="${ui.studyMaterials}"><button class="learning-toggle" type="button" data-panel="hint-${task.id}" aria-controls="hint-${task.id}" aria-expanded="false"><span>${ui.hint}</span><i aria-hidden="true">+</i></button><button class="learning-toggle" type="button" data-panel="solution-${task.id}" aria-controls="solution-${task.id}" aria-expanded="false"><span>${ui.solution}</span><i aria-hidden="true">+</i></button></div>
      <section class="learning-panel hint-panel ${hintTbd ? 'is-tbd' : ''}" id="hint-${task.id}" hidden><span class="learning-label">${ui.hintLabel}</span>${renderContent(task, 'hint', 'learning-copy')}</section>
      <section class="learning-panel solution-panel ${solutionTbd ? 'is-tbd' : ''}" id="solution-${task.id}" hidden><span class="learning-label">${ui.solutionLabel}</span>${renderContent(task, 'solution', 'learning-copy')}${answerReady ? `<div class="short-answer"><strong>${ui.shortAnswer}</strong>${renderContent(task, 'answer', 'answer-copy')}</div>` : ''}</section>
      <div class="dialog-actions"><button class="dialog-solved"></button><button class="dialog-save"></button><button class="copy-link">${ui.copyLink}</button></div>
      <label class="notes-label">${ui.notes}<textarea placeholder="${ui.notesPlaceholder}">${escapeHTML(state.notes[task.id] || '')}</textarea></label>
      <div class="source-links"><span>${ui.sourcePDFs}</span><a href="${task.pdf}" target="_blank" rel="noopener" hreflang="ru">${ui.problemPDF} ↗</a>${official ? `<a href="${escapeHTML(officialUrl)}" target="_blank" rel="noopener" hreflang="ru">${ui.solutionPDF(official.page)} ↗</a>` : ''}</div>
    </div>`;
    updateDialogActions(task);
    history.replaceState(null, '', `#task=${task.id}`);
    const dialog = $('#problem-dialog');
    if (!dialog.open) dialog.showModal();
    $('.dialog-solved').addEventListener('click', () => { toggleSolved(task.id); updateDialogActions(task); render(); });
    $('.dialog-save').addEventListener('click', () => { toggleSaved(task.id); updateDialogActions(task); render(); });
    $('.copy-link').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(location.href); showToast(ui.linkCopied); }
      catch { showToast(ui.copyFromBrowser); }
    });
    $('.notes-label textarea').addEventListener('input', event => { state.notes[task.id] = event.target.value; saveState(); });
    $$('.learning-toggle').forEach(button => button.addEventListener('click', () => {
      const panel = $('#' + button.dataset.panel);
      const willOpen = panel.hidden;
      $$('.learning-panel').forEach(item => { item.hidden = true; });
      $$('.learning-toggle').forEach(item => { item.setAttribute('aria-expanded', 'false'); item.querySelector('i').textContent = '+'; });
      if (willOpen) { panel.hidden = false; button.setAttribute('aria-expanded', 'true'); button.querySelector('i').textContent = '−'; typeset(panel); }
    }));
    typeset(content);
  }

  function closeDialog(){ if($('#problem-dialog').open) $('#problem-dialog').close(); history.replaceState(null,'','#problems'); render(); }
  $('#dialog-close').addEventListener('click',closeDialog);
  $('#problem-dialog').addEventListener('click',event=>{if(event.target===$('#problem-dialog')) closeDialog();});
  $('#problem-dialog').addEventListener('close',()=>{ if(currentTask && location.hash.startsWith('#task=')) history.replaceState(null,'','#problems'); currentTask=null; });

  function resetFilters(){ state.query='';state.difficulty='all';state.topics.clear();state.year='all';state.status='all';state.sort='year-desc';state.page=1;$('#search-input').value='';$('#difficulty-filter').value='all';$('#year-filter').value='all';$('#status-filter').value='all';$('#sort-select').value='year-desc';updateTopicPicker();render(); }
  $('#search-input').addEventListener('input',event=>{state.query=event.target.value;state.page=1;render();});
  [['difficulty-filter','difficulty'],['year-filter','year'],['status-filter','status'],['sort-select','sort']].forEach(([id,key])=>$('#'+id).addEventListener('change',event=>{state[key]=event.target.value;state.page=1;render();}));
  $('#clear-filters').addEventListener('click',resetFilters); $('#empty-reset').addEventListener('click',resetFilters);
  $('#topic-picker-toggle').addEventListener('click',()=>{const menu=$('#topic-menu');const willOpen=menu.hidden;menu.hidden=!willOpen;$('#topic-picker-toggle').setAttribute('aria-expanded',String(willOpen));});
  $('#clear-topics').addEventListener('click',()=>{state.topics.clear();state.page=1;updateTopicPicker();render();});
  document.addEventListener('click',event=>{if(!$('#topic-picker').contains(event.target)){ $('#topic-menu').hidden=true;$('#topic-picker-toggle').setAttribute('aria-expanded','false'); }});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!$('#topic-menu').hidden){$('#topic-menu').hidden=true;$('#topic-picker-toggle').setAttribute('aria-expanded','false');$('#topic-picker-toggle').focus();}});
  $$('.legend [data-difficulty]').forEach(button=>button.addEventListener('click',()=>{state.difficulty=button.dataset.difficulty;state.page=1;$('#difficulty-filter').value=state.difficulty;render();$('.results-line').scrollIntoView({behavior:'smooth'});}));
  $('#random-task').addEventListener('click',()=>{const list=filteredTasks();if(list.length)openTask(list[Math.floor(Math.random()*list.length)]);});

  function renderArchive() {
    const romans=['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII','XIII','XIV','XV','XVI','XVII','XVIII','XIX','XX','XXI'];
    $('#archive-grid').innerHTML=archive.map((item,index)=>`<a class="archive-card" href="${item.href}" target="_blank" rel="noopener" hreflang="ru"><span class="archive-year">${item.year}</span><span><h2>${ui.edition(romans[index])}</h2><p>${localizedDate(item.date)}</p><span class="archive-status">${item.searchable ? ui.catalogCount(item.count) : ui.originalPDF}</span></span><span class="arrow">↗</span></a>`).join('');
  }

  let timerSeconds = 3600, remaining = 3600, timerId = null, deadline = null;
  let timerStatus = 'Ready';
  const timerButtons = { Ready: 'timerStart', Running: 'timerPause', Paused: 'timerResume', Finished: 'timerRestart' };
  function formatTime(seconds) {
    return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  }
  function updateTimer() {
    $('#timer-time').textContent = formatTime(remaining);
    $('#timer-toggle').textContent = ui[timerButtons[timerStatus]];
    $('#timer-note').textContent = ui['timer' + timerStatus];
    document.title = timerId ? `${formatTime(remaining)} · kolmoggorov` : ui.title;
  }
  function stopTimer(status) {
    clearInterval(timerId);
    timerId = null;
    deadline = null;
    timerStatus = status;
  }
  function tick() {
    remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
    if (remaining === 0) { stopTimer('Finished'); showToast(ui.timeUp); }
    updateTimer();
  }
  $('#timer-toggle').addEventListener('click', () => {
    if (timerId) {
      remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      stopTimer(remaining ? 'Paused' : 'Finished');
      updateTimer();
    } else {
      if (remaining === 0) remaining = timerSeconds;
      deadline = Date.now() + remaining * 1000;
      timerId = setInterval(tick, 250);
      timerStatus = 'Running';
      tick();
    }
  });
  function resetTimer() {
    stopTimer('Ready');
    remaining = timerSeconds;
    updateTimer();
  }
  $('#timer-reset').addEventListener('click', resetTimer);
  $('#timer-preset').addEventListener('change', event => {
    timerSeconds = Number(event.target.value) * 60;
    resetTimer();
  });

  populateFilters();
  applyLanguage(initialLanguage);
  const languageSelect = $('#language-select');
  languageSelect.disabled = false;
  languageSelect.addEventListener('change', event => applyLanguage(event.target.value, true));
  const initialHash=location.hash;
  if(initialHash.startsWith('#task=')){const task=tasks.find(item=>item.id===initialHash.slice(6));if(task)openTask(task);}
  else if(['#archive','#about'].includes(initialHash))switchView(initialHash.slice(1),false);
})();
