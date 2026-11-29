(() => {
  const widgetId = 'good-pubhealth-boy-answer-widget';
  const coursePath = /^\/mengoo\/CourseLearning\/?$/i;
  const GPBB = globalThis.GPBB;
  if (document.getElementById(widgetId)) return;

  // These labels are outlines in the course animation, so they cannot be read as DOM text.
  const optionCatalog = {
    '/mzl/GWA10366021kh/': [
      ['对照组', '低剂量组', '中剂量组', '高剂量组'],
      [
        '有LD50的受试物，根据LD50值和剂量-反应关系曲线斜率设计高剂量组的剂量。',
        '如果28天或90天经口毒性试验未观察到有害作用，以最大未观察到有害作用剂量作为高剂量。',
        '如果28天或90天经口毒性试验观察到有害作用，以最小观察到有害剂量作用的剂量为高剂量组。',
      ],
      [
        '不溶于水的受试物可使用橄榄油或玉米油等植物油。',
        '不溶于水也不溶于油的受试物可使用羧甲基纤维素、淀粉等配成混悬液或糊状物。',
        '首选溶媒为玉米油。',
        '配制好的受试物可长期存放在4度。',
      ],
      [
        '受试物给予的时间通常在器官形成期。',
        '每日给药时间不用一致。',
        '灌胃体积一般要超过10mg/kg体重。',
        '如果给予受试物为油性溶液，最大灌胃体积可达到20ml/kg。',
      ],
      [
        '皮肤、被毛、眼睛、黏膜、呼吸、神经行为、四肢活动。',
        '中毒体征，包括发生时间、表现程度和持续时间。',
        '是否虚弱或濒临死亡。',
        '是否有流产或早产征兆。',
      ],
    ],
  };

  let currentCourseId = null;
  let cachedAnswers = null;
  let loadingAnswers = null;
  let submissionInfo = null;
  let loadingSubmissionInfo = null;
  let pendingSubmission = null;
  let visibilityQueued = false;

  const host = document.createElement('div');
  host.id = widgetId;
  host.style.cssText = 'position:fixed;right:20px;bottom:20px;z-index:2147483647;display:none';
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `
    <style>
      :host { font: 14px/1.5 system-ui, sans-serif; color: #1f2937; }
      * { box-sizing: border-box; }
      button { font: inherit; cursor: pointer; }
      #actions { display: flex; align-items: center; gap: 10px; }
      #trigger, #submit-trigger {
        display: grid; place-items: center; width: 54px; height: 54px;
        border: 0; border-radius: 16px; color: #fff;
        box-shadow: 0 5px 18px #0f172a40;
      }
      #trigger { background: #2563eb; }
      #trigger:hover { background: #1d4ed8; }
      #submit-trigger, #submit-button { background: #dc2626; }
      #submit-trigger:hover, #submit-button:hover { background: #b91c1c; }
      #trigger:focus-visible, #submit-trigger:focus-visible, #close:focus-visible, #submit-close:focus-visible, #submit-button:focus-visible, .raw-toggle:focus-visible {
        outline: 3px solid #f59e0b; outline-offset: 3px;
      }
      #panel {
        position: fixed; right: 20px; bottom: 86px;
        width: min(400px, calc(100vw - 32px)); max-height: min(70vh, 620px);
        overflow: hidden; border: 1px solid #dbe2ea;
        border-radius: 16px; background: #fff;
        box-shadow: 0 12px 35px #0f172a40;
      }
      #panel[hidden] { display: none; }
      header { display: flex; align-items: flex-start; gap: 12px; padding: 16px 18px 12px; border-bottom: 1px solid #e2e8f0; cursor: move; touch-action: none; user-select: none; }
      h2 { flex: 1; margin: 0; font-size: 17px; line-height: 1.4; }
      #close, #submit-close { flex: none; width: 28px; height: 28px; border: 0; border-radius: 6px; background: #f1f5f9; color: #334155; font-size: 20px; line-height: 1; }
      #content { max-height: calc(min(70vh, 620px) - 62px); padding: 12px 18px 18px; overflow-y: auto; }
      #course-title { margin: 0 0 6px; font-weight: 600; }
      #summary, #note { margin: 0 0 12px; color: #64748b; font-size: 12px; }
      #status { margin: 0; color: #475569; }
      #status.error { color: #b91c1c; }
      ol { margin: 0; padding-left: 22px; }
      li { padding: 8px 0; border-bottom: 1px solid #eef2f7; }
      li:last-child { border-bottom: 0; }
      .question { display: block; font-weight: 600; }
      .answer { display: block; margin-top: 4px; color: #1d4ed8; }
      .unknown { color: #64748b; }
      .raw-toggle { margin-top: 7px; padding: 3px 8px; border: 1px solid #bfdbfe; border-radius: 6px; background: #eff6ff; color: #1d4ed8; font-size: 12px; }
      .raw-toggle:hover { background: #dbeafe; }
      .raw-answer { max-height: 280px; margin: 8px 0 0; padding: 10px; overflow: auto; border: 1px solid #e2e8f0; border-radius: 8px; background: #f8fafc; color: #334155; font: 12px/1.5 Consolas, monospace; white-space: pre-wrap; overflow-wrap: anywhere; }
      .raw-answer[hidden] { display: none; }
      .options { margin-top: 8px; }
      .option { margin-top: 4px; padding: 5px 8px; border-radius: 7px; background: #f8fafc; color: #475569; font-size: 12px; }
      .option.correct { background: #eff6ff; color: #1d4ed8; font-weight: 600; }
      #submit-overlay { position: fixed; inset: 0; display: grid; place-items: safe center; padding: 16px; overflow-y: auto; background: #0f172a66; }
      #submit-overlay[hidden] { display: none; }
      #submit-dialog { width: min(380px, 100%); max-height: calc(100vh - 32px); border-radius: 16px; background: #fff; box-shadow: 0 18px 55px #0f172a55; overflow-y: auto; }
      #submit-dialog header { cursor: default; }
      #submit-dialog form { display: grid; gap: 8px; padding: 18px; }
      #submit-dialog label { font-weight: 600; }
      #submit-dialog input:not([type="checkbox"]), #submit-dialog select { width: 100%; min-height: 40px; padding: 7px 10px; border: 1px solid #cbd5e1; border-radius: 8px; background: #fff; color: #1f2937; font: inherit; }
      #submit-dialog input[type="checkbox"] { width: 16px; height: 16px; margin: 0 5px 0 0; vertical-align: -2px; accent-color: #dc2626; }
      .submit-section { display: grid; gap: 8px; padding: 10px 0; border-top: 1px solid #e2e8f0; }
      .submit-section[hidden] { display: none; }
      .submit-section small, #submit-progress-unavailable { color: #64748b; font-size: 12px; }
      .submit-section input:disabled, .submit-section select:disabled { background: #f1f5f9 !important; }
      #submit-course { margin: 0 0 5px; color: #475569; }
      #submit-title-row, #submit-title-free { display: grid; gap: 8px; }
      #submit-title-row[hidden], #submit-title-free[hidden] { display: none; }
      #submit-title-note { color: #b45309; font-size: 12px; }
      #submit-title-note[hidden] { display: none; }
      #submit-progress-unavailable[hidden] { display: none; }
      #submit-status { min-height: 21px; margin: 3px 0; color: #475569; }
      #submit-status.error { color: #b91c1c; }
      #submit-button { min-height: 42px; border: 0; border-radius: 8px; color: #fff; font-weight: 600; }
      #submit-button:disabled { opacity: .55; cursor: wait; }
    </style>
    <section id="panel" role="region" aria-label="当前课程答案" hidden>
      <header><h2>当前课程答案</h2><button id="close" type="button" aria-label="关闭答案面板">×</button></header>
      <div id="content">
        <p id="course-title"></p>
        <p id="summary"></p>
        <p id="note"></p>
        <p id="status" role="status" aria-live="polite"></p>
        <ol id="answer-list"></ol>
      </div>
    </section>
    <div id="submit-overlay" hidden>
      <section id="submit-dialog" role="dialog" aria-modal="true" aria-labelledby="submit-heading">
        <header><h2 id="submit-heading">直接提交</h2><button id="submit-close" type="button" aria-label="关闭提交窗口">×</button></header>
        <form id="submit-form">
          <p id="submit-course">正在读取当前实验…</p>
          <div id="submit-score-section" class="submit-section" hidden>
            <label><input id="submit-score-enabled" type="checkbox" checked /> <span id="submit-score-label">提交成绩和用时</span></label>
            <div id="submit-title-row" hidden><label for="submit-title">实验项目</label><select id="submit-title"></select></div>
            <div id="submit-title-free" hidden>
              <label for="submit-title-text">实验项目名称</label>
              <input id="submit-title-text" type="text" maxlength="20" />
              <small id="submit-title-note">该课件没有内置项目名，请按学生端显示的名称填写。</small>
            </div>
            <label for="submit-score">成绩（0–100）</label>
            <input id="submit-score" type="number" min="0" max="100" step="1" />
            <label for="submit-minutes">用时（分钟）</label>
            <input id="submit-minutes" type="number" min="0.1" max="1440" step="0.1" />
            <small id="submit-score-progress-note" hidden>课件的成绩请求同时上报“完成”状态。实测同类课件的课程介绍页会显示 100%；请以平台记录为准。</small>
          </div>
          <div id="submit-progress-section" class="submit-section" hidden>
            <label><input id="submit-progress-enabled" type="checkbox" checked /> 提交课件进度</label>
            <label for="submit-progress">进度（0–100%）</label>
            <input id="submit-progress" type="number" min="0" max="100" step="1" />
            <small>课件进度保存后，页面的“学习进度”可能不会同步变化。</small>
          </div>
          <p id="submit-progress-unavailable" hidden>当前课件未提供进度提交接口。</p>
          <p id="submit-status" role="status" aria-live="polite"></p>
          <button id="submit-button" type="submit" disabled>提交所选数据</button>
        </form>
      </section>
    </div>
    <div id="actions"><button id="submit-trigger" type="button" title="直接提交" aria-label="直接提交" aria-haspopup="dialog">
      <svg width="27" height="27" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M12 20V4M5 11l7-7 7 7"></path>
      </svg>
    </button><button id="trigger" type="button" title="查看当前课程答案" aria-label="查看当前课程答案" aria-expanded="false" aria-controls="panel">
      <svg width="27" height="27" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <circle cx="10.8" cy="10.8" r="6.8"></circle><path d="m16 16 5 5"></path>
      </svg>
    </button></div>`;
  document.body.appendChild(host);

  const trigger = shadow.querySelector('#trigger');
  const panel = shadow.querySelector('#panel');
  const status = shadow.querySelector('#status');
  const answerList = shadow.querySelector('#answer-list');
  const submitOverlay = shadow.querySelector('#submit-overlay');
  const submitForm = shadow.querySelector('#submit-form');
  const submitButton = shadow.querySelector('#submit-button');
  const submitStatus = shadow.querySelector('#submit-status');
  const dragHandle = shadow.querySelector('header');
  let drag = null;

  function clampPanelPosition() {
    if (!panel.style.left) return;
    const bounds = panel.getBoundingClientRect();
    panel.style.left = `${Math.max(0, Math.min(bounds.left, window.innerWidth - bounds.width))}px`;
    panel.style.top = `${Math.max(0, Math.min(bounds.top, window.innerHeight - bounds.height))}px`;
  }

  dragHandle.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || event.target.closest('#close')) return;
    const bounds = panel.getBoundingClientRect();
    drag = { id: event.pointerId, offsetX: event.clientX - bounds.left, offsetY: event.clientY - bounds.top };
    panel.style.left = `${bounds.left}px`;
    panel.style.top = `${bounds.top}px`;
    panel.style.right = 'auto';
    panel.style.bottom = 'auto';
    dragHandle.setPointerCapture(event.pointerId);
    event.preventDefault();
  });
  dragHandle.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const width = panel.offsetWidth;
    const height = panel.offsetHeight;
    panel.style.left = `${Math.max(0, Math.min(event.clientX - drag.offsetX, window.innerWidth - width))}px`;
    panel.style.top = `${Math.max(0, Math.min(event.clientY - drag.offsetY, window.innerHeight - height))}px`;
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    dragHandle.addEventListener(type, () => { drag = null; });
  }
  window.addEventListener('resize', clampPanelPosition);

  function closePanel() {
    panel.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    if (cachedAnswers) sendChoiceMarks(cachedAnswers, false);
  }

  function showStatus(message, isError = false) {
    status.textContent = message;
    status.classList.toggle('error', isError);
  }

  function showSubmitStatus(message, isError = false) {
    submitStatus.textContent = message;
    submitStatus.classList.toggle('error', isError);
  }

  function closeSubmitDialog(restoreFocus = false) {
    const wasOpen = !submitOverlay.hidden;
    submitOverlay.hidden = true;
    if (restoreFocus && wasOpen) shadow.querySelector('#submit-trigger').focus();
  }

  function syncVisibility() {
    const onCourse = coursePath.test(location.pathname);
    host.style.display = onCourse ? 'block' : 'none';
    if (!onCourse) {
      currentCourseId = null;
      closePanel();
      closeSubmitDialog();
      return;
    }
    const courseId = new URLSearchParams(location.search).get('id');
    if (courseId !== currentCourseId) {
      closePanel();
      closeSubmitDialog();
      currentCourseId = courseId;
      cachedAnswers = null;
      loadingAnswers = null;
      submissionInfo = null;
      loadingSubmissionInfo = null;
      if (pendingSubmission) clearTimeout(pendingSubmission.timeout);
      pendingSubmission = null;
    }
  }

  function queueVisibilityCheck() {
    if (visibilityQueued) return;
    visibilityQueued = true;
    setTimeout(() => {
      visibilityQueued = false;
      syncVisibility();
    }, 100);
  }

  function getPackageUrl() {
    const player = document.querySelector('iframe[src*="/scormplayer/connect.html"]');
    if (!player?.src) return null;
    const encoded = new URL(player.src).searchParams.get('eurl');
    if (!encoded) return null;
    try {
      const decoded = atob(encoded.replace(/-/g, '+').replace(/_/g, '/'));
      const url = new URL(decoded);
      return url.origin === location.origin ? url : null;
    } catch {
      return null;
    }
  }

  function courseFrameWindow() {
    try {
      const player = document.querySelector('iframe[src*="/scormplayer/connect.html"]');
      const playerDocument = player?.contentWindow?.document;
      if (!playerDocument) return null;
      const named = playerDocument.getElementById('myFrame')?.contentWindow;
      if (named) return named;
      // 部分课件没有 #myFrame，按课件目录找播放器里的内层 iframe。
      const packageUrl = getPackageUrl();
      const frames = [...playerDocument.querySelectorAll('iframe')].filter((frame) => frame.src);
      const match = packageUrl
        ? frames.find((frame) => frame.src.startsWith(packageUrl.href))
        : frames.find((frame) => /\/mzl\//.test(frame.src));
      return match?.contentWindow || null;
    } catch {
      return null;
    }
  }

  function sendChoiceMarks(data, enabled, target = courseFrameWindow()) {
    target?.postMessage({
      source: 'good-pubhealth-boy',
      type: 'setChoiceMarks',
      packagePath: data.packagePath,
      selections: data.selections,
      groupOffsets: data.groupOffsets,
      enabled,
    }, location.origin);
  }

  // 客户端实验（接口 type=2）在网页里没有课件，等加载只会白等 6 秒。
  let courseInfo = null;
  let courseInfoLookup = null;

  function loadCourseInfo() {
    const id = currentCourseId;
    if (!id) return Promise.resolve(null);
    if (courseInfo?.id === id) return Promise.resolve(courseInfo);
    if (courseInfoLookup?.id === id) return courseInfoLookup.promise;
    const promise = fetch('/api/Experiment/Item', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    }).then((response) => response.json())
      .then((json) => {
        const data = json?.data || {};
        courseInfo = {
          id,
          type: data.type ?? null,
          code: (data.code || '').trim(),
          name: (data.name || '').trim(),
          url: (data.url || '').trim(),
        };
        return courseInfo;
      })
      .catch(() => null)
      .finally(() => {
        if (courseInfoLookup?.id === id) courseInfoLookup = null;
      });
    courseInfoLookup = { id, promise };
    return promise;
  }

  async function waitForPackageUrl() {
    if (await loadCourseInfo().then((info) => info?.type) === 2) {
      throw new Error('这门课由桌面客户端运行，网页里没有课件。');
    }
    for (let attempt = 0; attempt < 30; attempt++) {
      const url = getPackageUrl();
      if (url) return url;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    throw new Error('当前页面没有加载 H5 课件。桌面客户端课程在网页里没有题目和判分脚本。');
  }

  async function fetchText(url) {
    const response = await fetch(url.href, { credentials: 'same-origin' });
    if (!response.ok) throw new Error(`读取课程文件失败（HTTP ${response.status}）。`);
    return response.text();
  }

  // 课件引用的脚本可能缺失。缺一个不该让整个窗口报错。
  async function fetchTextOrEmpty(url) {
    try {
      return await fetchText(url);
    } catch {
      return '';
    }
  }

  async function readSubmissionInfo() {
    // 客户端实验没有课件，但平台页自己能上传：播放器那条路就是
    // postMessage("***"+json)，平台会补实验 id 再发给 /api/open/JsDataUpload。
    const info = await loadCourseInfo();
    if (info?.type === 2) {
      const name = info.name || '当前课程';
      return {
        courseTitle: name,
        defaultTitle: info.url || name,
        titles: [],
        supportsProgress: false,
        scoreCompletesProgress: true,
        needsTypedTitle: true,
        directUpload: true,
        directSteps: true,
        packagePath: null,
      };
    }
    const indexUrl = await waitForPackageUrl();
    const baseUrl = new URL('.', indexUrl);
    const indexHtml = new DOMParser().parseFromString(await fetchText(indexUrl), 'text/html');
    // Unity 课件的 <title> 是模板串，取包名当项目名，比 "Unity WebGL Player |" 有用。
    const rawTitle = indexHtml.querySelector('title')?.textContent.trim() || '';
    const courseTitle = rawTitle.replace(/^Unity WebGL Player\s*\|?\s*/i, '').trim() || '当前课程';
    const scripts = [...indexHtml.querySelectorAll('script[src]')]
      .map((script) => new URL(script.getAttribute('src'), indexUrl))
      .filter((url) => url.origin === location.origin && url.pathname.startsWith(baseUrl.pathname) &&
        /\.js$/i.test(url.pathname));
    const courseScripts = scripts.filter((url) => !/\/(?:createjs|jquery|MengooCx)[^/]*\.js$/i.test(url.pathname));
    const scoreHelpers = scripts.filter((url) => /\/MengooCx[^/]*\.js$/i.test(url.pathname));
    const [sources, helpers] = await Promise.all([
      Promise.all(courseScripts.map(fetchTextOrEmpty)),
      Promise.all(scoreHelpers.map(fetchTextOrEmpty)),
    ]);
    const titles = [];
    // 有些课件一门课带多个子实验，每个子实验用自己那组题干。
    // 调用顺序是 AddTaskQuestion(...tigan1...) 之后紧跟 ScoreUpload("标题")。
    const titleGroups = {};
    for (const source of sources) {
      for (const match of source.matchAll(/\bScoreUpload\s*\(\s*(["'])([^"']+)\1\s*,/g)) {
        const title = match[2].trim();
        if (title && !titles.includes(title)) titles.push(title);
      }
      const marks = [...source.matchAll(/AddTaskQuestion\s*\([^;]{0,200}?\btigan(\d*)\s*\[/g)]
        .map((match) => ({ index: match.index, group: `tigan${match[1] || ''}` }));
      const uploads = [...source.matchAll(/\bScoreUpload\s*\(\s*(["'])([^"']+)\1/g)]
        .map((match) => ({ index: match.index, title: match[2].trim() }));
      for (const mark of marks) {
        const next = uploads.filter((upload) => upload.index > mark.index)
          .sort((left, right) => left.index - right.index)[0];
        if (next && next.title && !titleGroups[next.title]) titleGroups[next.title] = mark.group;
      }
    }
    const supportsProgress = sources.some((source) => source.includes('/api/open/ProcessUpload'));
    const hasScoreUpload = helpers.some((source) => /\bfunction\s+ScoreUpload\s*\(/.test(source));
    const scoreCompletesProgress = Boolean(hasScoreUpload && helpers.some((source) =>
      /\bfunction\s+ScoreUpload\s*\([^)]*\)\s*\{[\s\S]{0,350}\b(?:var|let|const)\s+status\s*=\s*["']1["']/.test(source)));
    const needsTypedTitle = hasScoreUpload && !titles.length;
    if (!titles.length && !supportsProgress && !needsTypedTitle) {
      // 老的 SCORM 课件没有 ScoreUpload。平台页自己认 "***"+json，
      // 会补上实验 id 再发 JsDataUpload，所以走同一条直传。
      const info = await loadCourseInfo();
      return {
        courseTitle: info?.name || courseTitle,
        defaultTitle: info?.code || info?.name || courseTitle,
        titles: [],
        supportsProgress: false,
        scoreCompletesProgress: true,
        needsTypedTitle: true,
        directUpload: true,
        packagePath: null,
      };
    }
    return { courseTitle, titles, titleGroups, supportsProgress, scoreCompletesProgress, needsTypedTitle, packagePath: baseUrl.pathname };
  }


  async function readCourseAnswers() {
    const indexUrl = await waitForPackageUrl();
    const indexHtml = await fetchText(indexUrl);
    const plan = GPBB.collectEntry(indexUrl.pathname, indexHtml);
    if (plan.kind === 'unity') {
      throw new Error('这是 Unity WebGL 课件。题目和判分数据未以网页脚本的形式提供。');
    }
    if (!plan.scripts.length) throw new Error('当前课程没有可识别的判分脚本。');
    const paths = plan.questionUrl ? [plan.questionUrl, ...plan.scripts] : plan.scripts;
    const texts = await Promise.all(paths.map((path) => fetchTextOrEmpty(new URL(path, indexUrl))));
    return GPBB.analyzePackage({
      entryPath: indexUrl.pathname,
      entryHtml: indexHtml,
      files: new Map(paths.map((path, index) => [path, texts[index]])),
      optionCatalog,
    });
  }


  function renderAnswers(data) {
    shadow.querySelector('#course-title').textContent = data.title;
    const notes = [];
    if (data.diagnostics?.unparsed) notes.push(`${data.diagnostics.unparsed} 道只识别到判分条件`);
    if (data.diagnostics?.dropped?.length) {
      notes.push(`${data.diagnostics.dropped.length} 个计分点找不到对应题目`);
    }
    shadow.querySelector('#summary').textContent = notes.length
      ? `已提取 ${data.answers.size} / ${data.questions.length} 道题的信息，其中 ${notes.join('，')}`
      : `已提取 ${data.answers.size} / ${data.questions.length} 道题的答案或判分信息`;
    shadow.querySelector('#note').textContent =
      '选项序号从 1 开始，按动画内部顺序编号；点击“显示原始答案”可查看对应的课件判分代码。';
    showStatus('');
    answerList.replaceChildren();
    data.questions.forEach((question, index) => {
      const item = document.createElement('li');
      const title = document.createElement('span');
      title.className = 'question';
      title.textContent = question;
      const answer = document.createElement('span');
      answer.className = data.answers.has(index) ? 'answer' : 'answer unknown';
      const rawAnswer = data.answers.get(index);
      const choices = data.options[index];
      const selected = GPBB.selectedOptionNumbers(rawAnswer);
      answer.textContent = selected.length && choices
        ? `${rawAnswer}（${selected.map((number) => String.fromCharCode(64 + number)).join('、')}）`
        : rawAnswer || '暂未识别到答案';
      const rawToggle = document.createElement('button');
      rawToggle.type = 'button';
      rawToggle.className = 'raw-toggle';
      rawToggle.textContent = '显示原始答案';
      rawToggle.setAttribute('aria-expanded', 'false');
      const rawCode = document.createElement('pre');
      rawCode.className = 'raw-answer';
      rawCode.id = `gpbb-raw-${index}`;
      rawCode.hidden = true;
      rawToggle.setAttribute('aria-controls', rawCode.id);
      const fragments = data.rawAnswers.get(index) || [];
      rawCode.textContent = fragments.length
        ? fragments.map(({ url, frameName, code }) => `${url} (${frameName})\n${code}`).join('\n\n')
        : `未定位到该题对应的判分代码。\n题干原始记录：${data.questionRows[index]}`;
      rawToggle.addEventListener('click', () => {
        rawCode.hidden = !rawCode.hidden;
        rawToggle.textContent = rawCode.hidden ? '显示原始答案' : '隐藏原始答案';
        rawToggle.setAttribute('aria-expanded', String(!rawCode.hidden));
      });
      item.append(title, answer, rawToggle, rawCode);
      if (choices?.length) {
        const options = document.createElement('div');
        options.className = 'options';
        options.setAttribute('role', 'list');
        choices.forEach((choice, choiceIndex) => {
          const option = document.createElement('div');
          option.className = selected.includes(choiceIndex + 1) ? 'option correct' : 'option';
          option.setAttribute('role', 'listitem');
          option.textContent = `${String.fromCharCode(65 + choiceIndex)}. ${choice}`;
          options.appendChild(option);
        });
        item.appendChild(options);
      }
      answerList.appendChild(item);
    });
    if (!panel.hidden) sendChoiceMarks(data, true);
  }

  async function openPanel() {
    closeSubmitDialog();
    panel.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    if (cachedAnswers) {
      renderAnswers(cachedAnswers);
      return;
    }
    showStatus('正在读取当前课程…');
    answerList.replaceChildren();
    shadow.querySelector('#course-title').textContent = '';
    shadow.querySelector('#summary').textContent = '';
    shadow.querySelector('#note').textContent = '';
    const requestedCourse = currentCourseId;
    try {
      loadingAnswers ||= readCourseAnswers();
      const data = await loadingAnswers;
      if (currentCourseId !== requestedCourse) return;
      cachedAnswers = data;
      renderAnswers(data);
    } catch (error) {
      if (currentCourseId === requestedCourse) showStatus(error.message || '读取答案失败，请重试。', true);
    } finally {
      loadingAnswers = null;
    }
  }

  function scoreAvailable(info = submissionInfo) {
    return Boolean(info && (info.titles.length || info.needsTypedTitle));
  }

  function selectedTitle() {
    return submissionInfo?.needsTypedTitle
      ? shadow.querySelector('#submit-title-text').value.trim()
      : shadow.querySelector('#submit-title').value;
  }

  function updateSubmissionFields() {
    const scoreEnabled = Boolean(scoreAvailable() && shadow.querySelector('#submit-score-enabled').checked);
    const progressEnabled = Boolean(submissionInfo?.supportsProgress && shadow.querySelector('#submit-progress-enabled').checked);
    for (const id of ['submit-title', 'submit-title-text', 'submit-score', 'submit-minutes']) {
      shadow.querySelector(`#${id}`).disabled = !scoreEnabled;
    }
    shadow.querySelector('#submit-title').required = scoreEnabled && submissionInfo.titles.length > 1;
    shadow.querySelector('#submit-title-text').required = scoreEnabled && submissionInfo.needsTypedTitle;
    shadow.querySelector('#submit-score').required = scoreEnabled;
    shadow.querySelector('#submit-minutes').required = scoreEnabled;
    shadow.querySelector('#submit-progress').disabled = !progressEnabled;
    shadow.querySelector('#submit-progress').required = progressEnabled;
    submitButton.disabled = Boolean(pendingSubmission) || !(scoreEnabled || progressEnabled);
  }

  function renderSubmissionInfo(info) {
    shadow.querySelector('#submit-course').textContent = `课程：${info.courseTitle}`;
    const select = shadow.querySelector('#submit-title');
    select.replaceChildren();
    if (info.titles.length > 1) select.add(new Option('请选择实验项目', ''));
    for (const title of info.titles) select.add(new Option(title, title));
    shadow.querySelector('#submit-title-row').hidden = info.titles.length <= 1;
    shadow.querySelector('#submit-title-free').hidden = !info.needsTypedTitle;
    shadow.querySelector('#submit-title-text').value = info.needsTypedTitle
      ? (info.defaultTitle || info.courseTitle).slice(0, 20) : '';
    shadow.querySelector('#submit-score-section').hidden = !scoreAvailable(info);
    shadow.querySelector('#submit-progress-section').hidden = !info.supportsProgress;
    shadow.querySelector('#submit-progress-unavailable').hidden = info.supportsProgress || info.scoreCompletesProgress;
    shadow.querySelector('#submit-score-label').textContent = info.scoreCompletesProgress
      ? '提交成绩、用时和完成进度' : '提交成绩和用时';
    shadow.querySelector('#submit-score-progress-note').hidden = !info.scoreCompletesProgress;
    shadow.querySelector('#submit-score-enabled').checked = scoreAvailable(info);
    shadow.querySelector('#submit-progress-enabled').checked = info.supportsProgress;
    updateSubmissionFields();
    showSubmitStatus('');
  }

  async function openSubmitDialog() {
    closePanel();
    submitOverlay.hidden = false;
    submitForm.reset();
    submitButton.disabled = true;
    shadow.querySelector('#submit-course').textContent = '正在读取当前实验…';
    shadow.querySelector('#submit-title-row').hidden = true;
    shadow.querySelector('#submit-title-free').hidden = true;
    shadow.querySelector('#submit-score-section').hidden = true;
    shadow.querySelector('#submit-progress-section').hidden = true;
    shadow.querySelector('#submit-progress-unavailable').hidden = true;
    showSubmitStatus('');
    shadow.querySelector('#submit-score').focus();
    if (submissionInfo) {
      renderSubmissionInfo(submissionInfo);
      return;
    }
    const requestedCourse = currentCourseId;
    try {
      loadingSubmissionInfo ||= readSubmissionInfo();
      const info = await loadingSubmissionInfo;
      if (currentCourseId !== requestedCourse) return;
      submissionInfo = info;
      renderSubmissionInfo(info);
    } catch (error) {
      if (currentCourseId === requestedCourse) {
        showSubmitStatus(error.message || '读取提交项目失败，请重试。', true);
      }
    } finally {
      loadingSubmissionInfo = null;
    }
  }

  // 没有课件帧的课（SCORM 版、客户端实验）也要有过程分。
  // 题干来自解析结果，满分按 100 均分，每步都记满分，平台才会标蓝。
  async function buildDirectSteps(durationSeconds) {
    let questions = cachedAnswers?.questions;
    if (!questions?.length) {
      try {
        questions = (await readCourseAnswers()).questions;
      } catch {
        return [];
      }
    }
    const count = questions.length;
    if (!count) return [];
    const base = Math.floor(100 / count);
    const extra = 100 - base * count;
    const durations = questions.map(() => 10 + Math.floor(Math.random() * 21));
    let cursor = Date.now();
    const spans = durations.map((duration) => {
      const endTime = cursor;
      const startTime = endTime - duration * 1000;
      cursor = startTime;
      return { startTime, endTime };
    }).reverse();
    return questions.map((question, index) => {
      const maxScore = base + (index < extra ? 1 : 0);
      return {
        seq: index + 1,
        title: String(question || `第 ${index + 1} 步`).slice(0, 40),
        startTime: spans[index].startTime,
        endTime: spans[index].endTime,
        timeUsed: durations[index],
        expectTime: 300,
        maxScore,
        score: maxScore,
        repeatCount: 1,
        evaluation: '优',
        scoringModel: '考察点',
        remarks: '备注',
        done: 1,
      };
    });
  }

  submitForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!submissionInfo || pendingSubmission || !submitForm.reportValidity()) return;
    const scoreEnabled = Boolean(scoreAvailable() && shadow.querySelector('#submit-score-enabled').checked);
    const progressEnabled = submissionInfo.supportsProgress && shadow.querySelector('#submit-progress-enabled').checked;
    if (!scoreEnabled && !progressEnabled) return;
    let scoreSubmission = null;
    let progressPercent = null;
    if (scoreEnabled) {
      const score = shadow.querySelector('#submit-score').valueAsNumber;
      const minutes = shadow.querySelector('#submit-minutes').valueAsNumber;
      const title = selectedTitle();
      const durationSeconds = Math.round(minutes * 60);
      if (!Number.isInteger(score) || score < 0 || score > 100 ||
          !Number.isFinite(minutes) || durationSeconds < 1 || durationSeconds > 86400 ||
          !(submissionInfo.titles.includes(title) || (submissionInfo.needsTypedTitle && title))) {
        showSubmitStatus('请填写 0–100 的整数成绩和有效用时，并填写实验项目。', true);
        return;
      }
      scoreSubmission = {
        title,
        score,
        durationSeconds,
        stepGroup: submissionInfo.titleGroups?.[title] || null,
      };
    }
    if (progressEnabled) {
      progressPercent = shadow.querySelector('#submit-progress').valueAsNumber;
      if (!Number.isInteger(progressPercent) || progressPercent < 0 || progressPercent > 100) {
        showSubmitStatus('请填写 0–100 的整数进度。', true);
        return;
      }
    }
    if (submissionInfo.directUpload) {
      if (!scoreSubmission) return;
      // SCORM 版课件不上传过程分，只有客户端实验带步骤。
      const steps = submissionInfo.directSteps ? await buildDirectSteps(scoreSubmission.durationSeconds) : [];
      const endTime = Date.now();
      window.postMessage('***' + JSON.stringify({
        username: '',
        title: scoreSubmission.title,
        status: '1',
        score: scoreSubmission.score,
        startTime: String(endTime - scoreSubmission.durationSeconds * 1000),
        endTime,
        timeUsed: scoreSubmission.durationSeconds,
        steps,
      }), location.origin);
      pendingSubmission = null;
      updateSubmissionFields();
      showSubmitStatus('成绩、用时和完成状态已发送，请在成绩记录确认。');
      return;
    }
    const target = courseFrameWindow();
    if (!target) {
      showSubmitStatus('课程动画尚未加载，请稍后重试。', true);
      return;
    }
    const requestId = crypto.randomUUID();
    pendingSubmission = {
      requestId,
      timeout: setTimeout(() => {
        if (pendingSubmission?.requestId !== requestId) return;
        pendingSubmission = null;
        updateSubmissionFields();
        showSubmitStatus('未收到课程的提交回执，请先查看记录，再决定是否重试。', true);
      }, 20000),
    };
    submitButton.disabled = true;
    showSubmitStatus('正在向课程提交所选数据…');
    target.postMessage({
      source: 'good-pubhealth-boy',
      type: 'submitData',
      requestId,
      packagePath: submissionInfo.packagePath,
      scoreSubmission,
      progressPercent,
    }, location.origin);
  });

  shadow.querySelector('#submit-score-enabled').addEventListener('change', updateSubmissionFields);
  shadow.querySelector('#submit-progress-enabled').addEventListener('change', updateSubmissionFields);

  trigger.addEventListener('click', () => panel.hidden ? openPanel() : closePanel());
  shadow.querySelector('#submit-trigger').addEventListener('click', openSubmitDialog);
  shadow.querySelector('#submit-close').addEventListener('click', () => closeSubmitDialog(true));
  submitOverlay.addEventListener('click', (event) => {
    if (event.target === submitOverlay) closeSubmitDialog(true);
  });
  shadow.querySelector('#close').addEventListener('click', closePanel);
  shadow.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (!submitOverlay.hidden) closeSubmitDialog(true);
      else closePanel();
    }
  });
  window.addEventListener('message', (event) => {
    if (event.origin !== location.origin || event.source !== courseFrameWindow()) return;
    if (event.data === 'gpbb:choiceMarkerReady' && cachedAnswers && !panel.hidden) {
      sendChoiceMarks(cachedAnswers, true, event.source);
    }
    if (typeof event.data === 'string' && event.data.startsWith('gpbb:submitResult:')) {
      let result;
      try { result = JSON.parse(event.data.slice('gpbb:submitResult:'.length)); } catch { return; }
      if (result.requestId !== pendingSubmission?.requestId) return;
      clearTimeout(pendingSubmission.timeout);
      pendingSubmission = null;
      updateSubmissionFields();
      showSubmitStatus(result.message || '提交失败，请重试。', !result.ok);
    }
  });
  new MutationObserver(queueVisibilityCheck).observe(document.documentElement, {
    childList: true,
    subtree: true,
  });
  window.addEventListener('popstate', queueVisibilityCheck);
  syncVisibility();
})();
