// Good Pubhealth Boy 的纯解析模块：不碰 DOM，不联网。
// 浏览器里由 manifest 先于 answers.js 加载，挂到全局 GPBB；Node 里可以 require。
(function (root) {
  function parseQuestions(source) {
    const groups = new Map();
    const rawRows = new Map();
    for (const match of source.matchAll(/\b(?:var|let|const)\s+tigan(\d*)\s*=\s*(\[[\s\S]*?\])\s*;/g)) {
      const rows = JSON.parse(match[2]);
      if (!Array.isArray(rows)) throw new Error('课程题干格式无法识别。');
      const group = match[1] || '1';
      groups.set(group, rows.map((row) => String(row[0] || '未命名题目')));
      rawRows.set(group, rows.map((row) => JSON.stringify(row)));
    }
    return { groups, rawRows };
  }

  function parseInputChecks(frame) {
    const checks = [...frame.matchAll(/\b([A-Za-z_$][\w$]*)\.value\s*(>=|<=|===|==)\s*(["'])([^"']+)\3/g)];
    if (!checks.length) return null;
    const fields = new Map();
    for (const [, fieldName, operator, , value] of checks) {
      if (!fields.has(fieldName)) fields.set(fieldName, {});
      const field = fields.get(fieldName);
      if (operator === '>=') field.min = value;
      if (operator === '<=') field.max = value;
      if (operator === '==' || operator === '===') field.exact = value;
    }
    const ordered = [...fields.entries()].sort((a, b) => {
      const aNumber = Number(a[0].match(/\d+$/)?.[0] || 0);
      const bNumber = Number(b[0].match(/\d+$/)?.[0] || 0);
      return aNumber - bNumber;
    });
    const parts = ordered.map(([, field], index) => {
      let value = field.exact;
      if (!value && field.min && field.max) value = `${field.min}～${field.max}`;
      if (!value) value = field.min ? `不少于 ${field.min}` : `不多于 ${field.max}`;
      return `第 ${index + 1} 空：${value}`;
    });
    return parts.length ? `填写：${parts.join('；')}` : null;
  }

  function matchingDelimiter(source, start, open, close) {
    let depth = 0;
    let quote = null;
    for (let i = start; i < source.length; i++) {
      const char = source[i];
      if (quote) {
        if (char === '\\') i++;
        else if (char === quote) quote = null;
      } else if (source.startsWith('//', i)) {
        const end = source.indexOf('\n', i + 2);
        if (end === -1) return -1;
        i = end;
      } else if (source.startsWith('/*', i)) {
        const end = source.indexOf('*/', i + 2);
        if (end === -1) return -1;
        i = end + 1;
      } else if (char === '"' || char === "'" || char === '`') {
        quote = char;
      } else if (char === open) {
        depth++;
      } else if (char === close && --depth === 0) {
        return i;
      }
    }
    return -1;
  }

  function enclosingConditions(frame, position) {
    const conditions = [];
    for (const match of frame.matchAll(/\bif\s*\(/g)) {
      if (match.index > position) break;
      const open = frame.indexOf('(', match.index);
      const end = matchingDelimiter(frame, open, '(', ')');
      if (end < 0) continue;
      const bodyStart = frame.indexOf('{', end + 1);
      if (bodyStart < 0 || frame.slice(end + 1, bodyStart).trim()) continue;
      const bodyEnd = matchingDelimiter(frame, bodyStart, '{', '}');
      if (bodyStart < position && position < bodyEnd) {
        conditions.push(frame.slice(open + 1, end));
      }
    }
    return conditions;
  }

  function answerFromCondition(conditions, question) {
    const condition = conditions.at(-1) || '';
    const choices = [...condition.matchAll(/\b([A-Za-z_$][\w$]*)\.currentFrame\s*==\s*([01])/g)];
    if (choices.length) {
      const selected = choices.filter((match) => match[2] === '1')
        .map((match) => Number(match[1].match(/\d+$/)?.[0]))
        .filter(Number.isFinite);
      if (selected.length) return `正确选项：第 ${selected.join('、')} 项`;
    }
    const number = condition.match(/^\s*(?:now_num|nowNum|num)\s*={2,3}\s*(?:["'](\d+)["']|(\d+))\s*$/);
    if (number) return `正确选项：第 ${number[1] || number[2]} 项`;
    const input = condition.match(/\b[A-Za-z_$][\w$]*\.value\s*==?=?\s*["']?([\d.]+%?)/);
    if (input) return `填写：${input[1]}`;
    const count = condition.match(/\bnumcs\s*==\s*(\d+)/);
    if (count) return `设置数量：${count[1]}`;
    const item = condition.match(/\bpdtznume\s*==\s*(\d+)/);
    if (item && conditions.some((value) => /\b(?:nowdown\s*==\s*pdtznume|pdtznume\s*==\s*nowdown)\b/.test(value))) {
      if (/试剂的选择|模板是/.test(question)) {
        const reagent = question.split(/[－—]/).at(-1).trim();
        return `选择并放入对应位置：第 ${item[1]} 项（${reagent}）`;
      }
      return `正确选项：第 ${item[1]} 项（拖入 EP 管）`;
    }
    return null;
  }

  function parseScoredInputs(frame) {
    const values = new Map();
    for (const match of frame.matchAll(/\bif\s*\(\s*s_zhi(\d+)\s*==\s*([\d.]+)\s*\)\s*\{\s*tk_fz\[\1\]\s*=\s*[1-9]\d*/g)) {
      values.set(Number(match[1]), match[2]);
    }
    if (!values.size) return null;
    return `填写：${[...values].sort((a, b) => a[0] - b[0])
      .map(([index, value]) => `第 ${index + 1} 空 ${value}`).join('；')}`;
  }

  function readChoiceArray(frame) {
    const match = frame.match(/\bright_arr\s*=\s*\[([01,\s]+)\]/);
    if (!match) return null;
    const selected = match[1].split(',').flatMap((value, index) => value.trim() === '1' ? [index + 1] : []);
    return selected.length ? `正确选项：第 ${selected.join('、')} 项` : null;
  }

  function readClickSequence(frame) {
    if (!/\bswitch\s*\(\s*clickNum\s*\)/.test(frame)) return null;
    const steps = [...frame.matchAll(/\bcase\s+(\d+)\s*:\s*if\s*\(\s*((?:nowNum\s*==\s*\d+\s*)(?:\|\|\s*nowNum\s*==\s*\d+\s*)*)\)/g)];
    if (!steps.length || !steps.every((step, i) => Number(step[1]) === i + 1)) return null;
    const options = steps.map((step) => [...step[2].matchAll(/\bnowNum\s*==\s*(\d+)/g)].map((match) => match[1]));
    return `点击顺序：${options.map((items) => items.length === 1 ? items[0] : `(${items.join(' 或 ')})`).join(' → ')}`;
  }

  function readNumberedAnswer(frame, conditions, question) {
    const exact = answerFromCondition(conditions, question);
    if (exact) return exact;
    if (conditions.some((condition) => /^\s*now_num\s*==\s*right_num\s*$/.test(condition))) {
      const matches = [...frame.matchAll(/\bright_num\s*=(?!=)\s*([1-9]\d*)\b/g)];
      const numbers = new Set(matches.map((match) => match[1]));
      if (numbers.size === 1) return `正确选项：第 ${numbers.values().next().value} 项`;
    }
    const described = describeCondition(conditions);
    if (described) return described;
    if (conditions.length) return `判分条件：${conditions.join(' 且 ').replace(/\s+/g, ' ').trim()}`;
    return '到达该步骤后计分';
  }

  function parseAnswerScripts(sources, groups) {
    const answers = new Map();
    const rawAnswers = new Map();
    const numberedPoints = new Map();
    const dropped = [];
    const offsets = new Map();
    let offset = 0;
    for (const [group, questions] of groups) {
      offsets.set(group, offset);
      offset += questions.length;
    }
    for (const { url, source } of sources) {
      const part = url.pathname.match(/\/part(\d+)\.js$/i);
      const group = groups.size === 1 ? '1' : part?.[1] || '1';
      const questions = groups.get(group) || [];
      if (!questions.length && groups.size) continue;
      const base = offsets.get(group);
      const frames = [...source.matchAll(/\bthis\.(frame_\d+)\s*=\s*function\s*\(\)\s*\{/g)];
      for (let i = 0; i < frames.length; i++) {
        const start = frames[i].index;
        const openingBrace = start + frames[i][0].length - 1;
        const nextFrame = frames[i + 1]?.index ?? source.length;
        const frameSource = source.slice(start, nextFrame);
        const end = matchingDelimiter(frameSource, openingBrace - start, '{', '}');
        const originalFrame = end < 0 ? frameSource : frameSource.slice(0, end + 1);
        const frame = originalFrame
          .replace(/\/\*[\s\S]*?\*\//g, '')
          .replace(/^[ \t]*\/\/.*$/gm, '');
        const recordRaw = (localIndex, groupOffset = base) => {
          const key = groupOffset + localIndex;
          if (!rawAnswers.has(key)) rawAnswers.set(key, []);
          const list = rawAnswers.get(key);
          const frameName = frames[i][1];
          if (list.some((entry) => entry.url === url.pathname && entry.sourceOffset === start)) return;
          const code = originalFrame.trim();
          list.push({
            url: url.pathname,
            frameName,
            sourceOffset: start,
            code: code.length > 12000
              ? `${code.slice(0, 6000)}\n…中间代码已省略…\n${code.slice(-6000)}` : code,
          });
        };
        const number = frame.match(/\bcurrent_jfnum\s*=\s*(\d+)/) ||
          frame.match(/\bstartsteps\s*\(\s*(\d+)\s*\)/);
        const hasSamplingGroups = groups.has('2') && /\bjf[12]_list\[/.test(frame);
        if (number && !hasSamplingGroups) {
          const localIndex = Number(number[1]);
          if (questions.length && localIndex >= questions.length) {
            dropped.push({ group, index: localIndex, reason: '题号超出题干条数' });
          }
          if (localIndex < questions.length) {
            recordRaw(localIndex);
            let answer = readChoiceArray(frame);
            const scored = [...frame.matchAll(/\b(?:S\.)?jf_num(\d+)\s*=\s*1\b/g)]
              .find((match) => Number(match[1]) === localIndex + 1);
            if (!answer && scored) {
              answer = answerFromCondition(enclosingConditions(frame, scored.index), questions[localIndex]);
            }
            if (!answer) answer = parseInputChecks(frame);
            if (!answer && scored) {
              const conditions = enclosingConditions(frame, scored.index);
              answer = conditions.length ? readNumberedAnswer(frame, conditions, questions[localIndex])
                : '到达该步骤后计分';
            }
            if (answer) answers.set(base + localIndex, answer);
          }
        }
        for (const match of frame.matchAll(/\bjf([12])_list\[(\d+)\]\s*=\s*[1-9]\d*\b/g)) {
          const localIndex = Number(match[2]);
          const rows = groups.get(match[1]);
          if (!rows) continue;
          if (localIndex >= rows.length) {
            dropped.push({ group: match[1], index: localIndex, reason: '计分点超出该组题干条数' });
            continue;
          }
          const groupOffset = offsets.get(match[1]);
          recordRaw(localIndex, groupOffset);
          answers.set(groupOffset + localIndex, readNumberedAnswer(frame, enclosingConditions(frame, match.index), rows[localIndex]));
        }
        if (!groups.size) {
          const scores = [...frame.matchAll(/\b(?:S\.jf_num(\d+)|jf_num\[(\d+)\])\s*=(?!=)\s*[1-9]\d*(?=\s*[;}])/g)];
          const scoreIndexes = new Set(scores.map((match) => Number(match[1] ?? match[2]) - (match[1] ? 1 : 0)));
          for (const match of scores) {
            const index = Number(match[1] ?? match[2]) - (match[1] ? 1 : 0);
            if (index < 0) continue;
            recordRaw(index, 0);
            const choice = scoreIndexes.size === 1 ? readChoiceArray(frame) : null;
            const answer = choice || readNumberedAnswer(frame, enclosingConditions(frame, match.index), '');
            if (choice || !numberedPoints.has(index) || (!numberedPoints.get(index).startsWith('正确选项') && answer.startsWith('正确选项'))) {
              numberedPoints.set(index, answer);
            }
          }
        }
        for (const match of frame.matchAll(/\b(jfArr|jfarr|jf_num)\[(\d+)\]\s*=\s*([1-9]\d*\b|jf2_dt\b)/g)) {
          const localIndex = Number(match[2]) - (match[1] === 'jf_num' ? 0 : 1);
          if (localIndex < 0 || (questions.length && localIndex >= questions.length)) {
            dropped.push({ group, index: localIndex, reason: '计分点超出题干条数' });
            continue;
          }
          recordRaw(localIndex);
          const conditions = enclosingConditions(frame, match.index);
          let answer = answerFromCondition(conditions, questions[localIndex]);
          if (match[1] === 'jfArr') {
            const count = conditions.at(-1)?.match(/^\s*right_num\s*==\s*(\d+)\s*$/);
            const optionLimit = count && frame.match(/\bfor\s*\(\s*var k2\s*=\s*1;\s*k2\s*<\s*(\d+)[^\n]+/);
            if (optionLimit && Number(optionLimit[1]) - 1 === Number(count[1]) &&
                /\bcurrentFrame\s*==\s*1\s*\)\s*\{[^{}]*\bright_num\+\+/.test(frame)) {
              answer = `全选，共 ${count[1]} 项`;
            }
            answer ||= readClickSequence(frame) || readNumberedAnswer(frame, conditions, questions[localIndex]);
          }
          if (!answer && !conditions.length && /完成实验|完成操作/.test(questions[localIndex])) {
            answer = '完成该步骤后自动计分';
          }
          if (answer) answers.set(base + localIndex, answer);
        }
        if (questions.length === 6 && /\btk_fz\[/.test(frame)) {
          const inputs = parseScoredInputs(frame);
          if (inputs) {
            recordRaw(5);
            answers.set(base + 5, inputs);
          }
        }
      }
    }
    return { answers, rawAnswers, numberedPoints, dropped };
  }

  function selectedOptionNumbers(answer) {
    const match = answer?.match(/^正确选项：第 ([\d、]+) 项/);
    return match ? match[1].split('、').map(Number) : [];
  }

  // 只认三种明确的写法：选择数组、选项帧标志、输入框取值。
  // 认不出就返回 null，由调用方显示原始条件，不猜答案。
  const FRAME_FLAG = /((?:[A-Za-z_$][\w$]*|S\[[^\]]+\])(?:\.[A-Za-z_$][\w$]*)*)\.currentFrame\s*={2,3}\s*([01])/g;
  const ARRAY_FLAG = /([A-Za-z_$][\w$.]*)\.toString\(\)\s*={2,3}\s*["']([\d,\s]+)["']/g;
  const TEXT_FILL = /((?:[A-Za-z_$][\w$]*|S\[[^\]]+\])(?:\.[A-Za-z_$][\w$]*)*)\s*={2,3}\s*["']([^"']+)["']/g;

  function lastNumber(text) {
    const found = [...text.matchAll(/(\d+)/g)];
    return found.length ? Number(found[found.length - 1][1]) : null;
  }

  function describeCondition(conditions) {
    const text = conditions.join(' && ');
    const groups = new Map();
    const slot = (prefix) => {
      if (!groups.has(prefix)) groups.set(prefix, new Map());
      return groups.get(prefix);
    };
    for (const match of text.matchAll(ARRAY_FLAG)) {
      match[2].split(',').forEach((value, index) => slot(match[1]).set(index + 1, value.trim() === '1'));
    }
    for (const match of text.matchAll(FRAME_FLAG)) {
      // 只认选项帧。命名不含 xz 的 currentFrame 当作流程标志。
      if (!/xz/i.test(match[1])) continue;
      const index = lastNumber(match[1]);
      if (index) slot(match[1].replace(/\d+(?!.*\d)/, '#')).set(index, match[2] === '1');
    }
    let best = null;
    for (const flags of groups.values()) if (!best || flags.size > best.size) best = flags;
    if (best) {
      const selected = [...best].filter(([, on]) => on).map(([index]) => index).sort((a, b) => a - b);
      if (selected.length) return `正确选项：第 ${selected.join('、')} 项`;
    }

    const fills = new Map();
    for (const match of text.matchAll(TEXT_FILL)) {
      const field = match[1];
      if (!/(?:\.text|\.value|\.txt\.text)$/i.test(field) && !/^da\d+$/i.test(field)) continue;
      const order = /^da(\d+)$/i.test(field) ? Number(field.slice(2)) : fills.size + 1;
      fills.set(field, { order, value: match[2] });
    }
    if (fills.size) {
      const values = [...fills.values()].sort((a, b) => a.order - b.order).map((fill) => fill.value);
      return `填写：${values.join('；')}`;
    }

    const count = text.match(/\.length\s*={2,3}\s*(\d+)/);
    if (count) return `选中 ${count[1]} 项后计分`;
    return null;
  }

  // ---------- 课件包入口 ----------

  const LIBRARY_SCRIPT = /\/(?:createjs|jquery|MengooCx|scoparams|UnityLoader|APIWrapper|Scorm12|swfobject|SCOFunctions)[^/]*\.js$/i;

  function splitPath(pathname) {
    const clean = pathname.split(/[?#]/)[0];
    const cut = clean.lastIndexOf('/');
    return cut < 0 ? '/' : clean.slice(0, cut + 1);
  }

  function resolvePath(base, ref) {
    if (!ref || /^(?:[a-z]+:)?\/\//i.test(ref) || ref.startsWith('data:') || ref.startsWith('#')) return null;
    const clean = ref.split(/[?#]/)[0];
    if (clean.startsWith('/')) return clean;
    const parts = base.split('/').filter(Boolean);
    for (const piece of clean.split('/')) {
      if (!piece || piece === '.') continue;
      if (piece === '..') parts.pop();
      else parts.push(piece);
    }
    return `/${parts.join('/')}`;
  }

  // 只读入口 HTML，决定要抓哪些文件。答案解析从这里开始，不依赖课名。
  function collectEntry(entryPath, entryHtml) {
    const base = splitPath(entryPath);
    const title = (entryHtml.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').trim() || '当前课程';
    const scripts = [...entryHtml.matchAll(/<script[^>]+src=["']([^"']+)["']/gi)]
      .map((match) => resolvePath(base, match[1]))
      .filter((path) => path && path.startsWith(base) && /\.(?:js|txt)$/i.test(path));
    const libraries = scripts.filter((path) => LIBRARY_SCRIPT.test(path));
    const courseScripts = scripts.filter((path) => /\.js$/i.test(path) && !LIBRARY_SCRIPT.test(path));
    const kind = libraries.some((path) => /\/UnityLoader\.js$/i.test(path))
      ? 'unity'
      : libraries.some((path) => /\/(?:Scorm12|APIWrapper)\.js$/i.test(path))
        ? 'scorm'
        : libraries.some((path) => /\/createjs\.js$/i.test(path)) ? 'createjs' : 'unknown';
    return {
      base,
      title,
      kind,
      scripts: courseScripts,
      libraries,
      questionUrl: scripts.find((path) => /\/Tigan\.txt$/i.test(path)) || null,
    };
  }

  function analyzePackage({ entryPath, entryHtml, files, optionCatalog = {} }) {
    const entry = collectEntry(entryPath, entryHtml);
    const read = (path) => (path && files.has(path) ? files.get(path) : '');
    const base = { entry, packagePath: entry.base, kind: entry.kind, title: entry.title };
    if (entry.kind === 'unity') {
      return {
        ...base,
        questions: [],
        questionRows: [],
        answers: new Map(),
        rawAnswers: new Map(),
        options: [],
        selections: {},
        groupOffsets: {},
        diagnostics: { unity: true, scripts: 0, answerScripts: 0, hasQuestionFile: false, counted: 0, unparsed: 0, dropped: [] },
      };
    }
    const questionSource = read(entry.questionUrl);
    const { groups, rawRows } = parseQuestions(questionSource);
    const sources = entry.scripts.map((path) => ({ url: { pathname: path }, source: read(path) }));
    const { answers, rawAnswers, numberedPoints, dropped } = parseAnswerScripts(sources, groups);

    if (!groups.size) {
      const entries = [...numberedPoints].sort(([a], [b]) => a - b);
      if (!entries.length) throw new Error('当前课件没有找到题干或编号的判分记录。');
      const diagnostics = {
        unity: false,
        scripts: entry.scripts.length,
        answerScripts: sources.filter((source) => source.source).length,
        hasQuestionFile: false,
        counted: entries.length,
        unparsed: entries.filter(([, answer]) => answer.startsWith('判分条件')).length,
        dropped,
      };
      return {
        ...base,
        questions: entries.map(([index]) => `计分点 ${index + 1}`),
        answers: new Map(entries.map(([, answer], position) => [position, answer])),
        rawAnswers: new Map(entries.map(([index], position) => [position, rawAnswers.get(index)])),
        questionRows: [],
        options: [],
        selections: {},
        groupOffsets: {},
        diagnostics,
      };
    }

    const questions = [...groups].flatMap(([group, rows]) =>
      rows.map((text) => (groups.size === 1 ? text : `第 ${group} 部分：${text}`)));
    const questionRows = [...groups.keys()].flatMap((group) => rawRows.get(group));
    const selections = {};
    const groupOffsets = {};
    let offset = 0;
    for (const [group, rows] of groups) {
      groupOffsets[group] = offset;
      selections[group] = {};
      rows.forEach((_question, index) => {
        const selected = selectedOptionNumbers(answers.get(offset + index));
        if (selected.length) selections[group][index] = selected;
      });
      offset += rows.length;
    }
    const diagnostics = {
      unity: false,
      scripts: entry.scripts.length,
      answerScripts: sources.filter((source) => source.source).length,
      hasQuestionFile: Boolean(entry.questionUrl),
      counted: questions.length,
      unparsed: questions.filter((_question, index) => {
        const answer = answers.get(index);
        return answer ? answer.startsWith('判分条件') : true;
      }).length,
      dropped,
    };
    return {
      ...base,
      questions,
      questionRows,
      answers,
      rawAnswers,
      options: optionCatalog[entry.base] || [],
      selections,
      groupOffsets,
      diagnostics,
    };
  }

  const api = {
    parseQuestions,
    parseAnswerScripts,
    selectedOptionNumbers,
    describeCondition,
    collectEntry,
    analyzePackage,
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GPBB = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);

