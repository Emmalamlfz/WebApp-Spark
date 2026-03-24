"use strict";

const STORAGE_KEY = "spark-vault.v1";
const PROMPT_TARGET_GUIDE = {
  general: "通用脑暴，优先给出可执行方向和下一步动作",
  writing: "写作创作，产出文章/脚本/表达结构与亮点句式",
  product: "产品方案，给出用户痛点、方案拆解、优先级与指标",
  coding: "代码实现，给出技术方案、模块划分、伪代码与风险点",
  marketing: "营销文案，给出受众洞察、卖点提炼和多版本文案",
};
const PROMPT_TONE_GUIDE = {
  professional: "专业清晰，逻辑严谨，少废话",
  concise: "简洁直接，重点优先，短句表达",
  creative: "发散创意，提出新颖角度和替代方案",
  friendly: "亲切自然，语气友好但保持信息密度",
};
const PROMPT_FORMAT_GUIDE = {
  structured: "结构化分点，按「背景-目标-方案-下一步」输出",
  table: "以表格为主，包含列：建议、原因、预期收益、执行难度",
  checklist: "输出可执行 checklist，按优先级排序并可打勾",
  plain: "纯文本，紧凑输出，不使用 markdown 表格",
};

const state = {
  sparks: [],
  prompt: {
    sourceSparkId: "",
  },
  filters: {
    query: "",
    rangeDays: "all",
    sortBy: "newest",
    starOnly: false,
  },
};

const dom = {
  captureForm: document.getElementById("captureForm"),
  titleInput: document.getElementById("titleInput"),
  contentInput: document.getElementById("contentInput"),
  tagsInput: document.getElementById("tagsInput"),
  searchInput: document.getElementById("searchInput"),
  rangeSelect: document.getElementById("rangeSelect"),
  sortSelect: document.getElementById("sortSelect"),
  starOnlyInput: document.getElementById("starOnlyInput"),
  sparkList: document.getElementById("sparkList"),
  timeline: document.getElementById("timeline"),
  tagCloud: document.getElementById("tagCloud"),
  statsBar: document.getElementById("statsBar"),
  flashbackContent: document.getElementById("flashbackContent"),
  refreshFlashbackBtn: document.getElementById("refreshFlashbackBtn"),
  exportBtn: document.getElementById("exportBtn"),
  importInput: document.getElementById("importInput"),
  sparkCardTemplate: document.getElementById("sparkCardTemplate"),
  promptTargetSelect: document.getElementById("promptTargetSelect"),
  promptToneSelect: document.getElementById("promptToneSelect"),
  promptFormatSelect: document.getElementById("promptFormatSelect"),
  generatePromptBtn: document.getElementById("generatePromptBtn"),
  copyPromptBtn: document.getElementById("copyPromptBtn"),
  promptOutput: document.getElementById("promptOutput"),
};

bootstrap();

function bootstrap() {
  state.sparks = readStorage();
  bindEvents();
  render();
}

function bindEvents() {
  dom.captureForm.addEventListener("submit", handleCreateSpark);
  dom.captureForm.addEventListener("keydown", (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
      event.preventDefault();
      dom.captureForm.requestSubmit();
    }
  });

  dom.searchInput.addEventListener("input", (event) => {
    state.filters.query = event.target.value.trim();
    render();
  });

  dom.rangeSelect.addEventListener("change", (event) => {
    state.filters.rangeDays = event.target.value;
    render();
  });

  dom.sortSelect.addEventListener("change", (event) => {
    state.filters.sortBy = event.target.value;
    render();
  });

  dom.starOnlyInput.addEventListener("change", (event) => {
    state.filters.starOnly = event.target.checked;
    render();
  });

  dom.refreshFlashbackBtn.addEventListener("click", () => {
    renderFlashback();
  });

  dom.sparkList.addEventListener("click", handleListAction);
  dom.exportBtn.addEventListener("click", exportSparks);
  dom.importInput.addEventListener("change", importSparks);
  dom.generatePromptBtn.addEventListener("click", handleGeneratePromptFromLatest);
  dom.copyPromptBtn.addEventListener("click", handleCopyPrompt);

  document.addEventListener("keydown", (event) => {
    if (event.key === "/" && document.activeElement !== dom.searchInput) {
      event.preventDefault();
      dom.searchInput.focus();
    }
  });
}

function handleCreateSpark(event) {
  event.preventDefault();

  const title = dom.titleInput.value.trim();
  const content = dom.contentInput.value.trim();
  const tags = parseTags(dom.tagsInput.value);

  if (!content) {
    dom.contentInput.focus();
    return;
  }

  const now = new Date().toISOString();
  state.sparks.unshift({
    id: crypto.randomUUID(),
    title,
    content,
    tags,
    createdAt: now,
    updatedAt: now,
    starred: false,
  });

  persistStorage();
  dom.captureForm.reset();
  dom.contentInput.focus();
  render();
}

function handleListAction(event) {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;

  const button = target.closest("button[data-action]");
  if (!button) return;

  const action = button.dataset.action;
  const card = button.closest(".spark-card");
  if (!card) return;

  const sparkId = card.dataset.sparkId;
  if (!sparkId) return;

  const spark = state.sparks.find((item) => item.id === sparkId);
  if (!spark) return;

  if (action === "toggleStar") {
    spark.starred = !spark.starred;
    spark.updatedAt = new Date().toISOString();
    persistStorage();
    render();
    return;
  }

  if (action === "copy") {
    const text = toShareText(spark);
    navigator.clipboard
      .writeText(text)
      .then(() => {
        button.textContent = "已复制";
        setTimeout(() => {
          button.textContent = "复制";
        }, 900);
      })
      .catch(() => {
        alert("复制失败，请手动复制。");
      });
    return;
  }

  if (action === "edit") {
    const nextTitle = prompt("编辑标题（可留空）", spark.title);
    if (nextTitle === null) return;
    const nextContent = prompt("编辑灵感内容", spark.content);
    if (nextContent === null) return;
    const nextTagsInput = prompt("编辑标签（逗号分隔）", spark.tags.join(", "));
    if (nextTagsInput === null) return;

    const normalizedContent = nextContent.trim();
    if (!normalizedContent) {
      alert("灵感内容不能为空。");
      return;
    }

    spark.title = nextTitle.trim();
    spark.content = normalizedContent;
    spark.tags = parseTags(nextTagsInput);
    spark.updatedAt = new Date().toISOString();
    persistStorage();
    render();
    return;
  }

  if (action === "toPrompt") {
    const promptText = buildPromptFromSpark(spark);
    state.prompt.sourceSparkId = spark.id;
    dom.promptOutput.value = promptText;
    dom.promptOutput.focus();
    dom.promptOutput.setSelectionRange(0, 0);
    return;
  }

  if (action === "delete") {
    const confirmed = confirm("确认删除这条灵感吗？");
    if (!confirmed) return;
    state.sparks = state.sparks.filter((item) => item.id !== sparkId);
    persistStorage();
    render();
  }
}

function handleGeneratePromptFromLatest() {
  const latestSpark = getLatestSpark();
  if (!latestSpark) {
    alert("暂无灵感可生成 Prompt，请先记录一条灵感。");
    return;
  }
  const promptText = buildPromptFromSpark(latestSpark);
  state.prompt.sourceSparkId = latestSpark.id;
  dom.promptOutput.value = promptText;
  dom.promptOutput.focus();
  dom.promptOutput.setSelectionRange(0, 0);
}

function handleCopyPrompt() {
  const text = dom.promptOutput.value.trim();
  if (!text) {
    alert("请先生成或输入 Prompt。");
    return;
  }
  navigator.clipboard
    .writeText(text)
    .then(() => {
      const original = dom.copyPromptBtn.textContent;
      dom.copyPromptBtn.textContent = "已复制";
      setTimeout(() => {
        dom.copyPromptBtn.textContent = original;
      }, 900);
    })
    .catch(() => {
      alert("复制失败，请手动复制。");
    });
}

function render() {
  const filtered = getFilteredSparks();
  renderStats(filtered);
  renderTagCloud(filtered);
  renderTimeline(filtered);
  renderSparkList(filtered);
  renderFlashback();
}

function renderStats(filtered) {
  const total = state.sparks.length;
  const starred = state.sparks.filter((spark) => spark.starred).length;
  const today = state.sparks.filter((spark) => isWithinDays(spark.createdAt, 1)).length;

  dom.statsBar.innerHTML = `
    <span>总计：<strong>${total}</strong></span>
    <span>当前视图：<strong>${filtered.length}</strong></span>
    <span>今日新增：<strong>${today}</strong></span>
    <span>收藏：<strong>${starred}</strong></span>
  `;
}

function renderTagCloud(filtered) {
  const counts = new Map();
  for (const spark of filtered) {
    for (const tag of spark.tags) {
      counts.set(tag, (counts.get(tag) || 0) + 1);
    }
  }

  if (counts.size === 0) {
    dom.tagCloud.innerHTML = `<span class="empty-note">暂无标签</span>`;
    return;
  }

  const tags = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  dom.tagCloud.innerHTML = "";

  for (const [tag, count] of tags.slice(0, 18)) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "tag-pill";
    btn.textContent = `#${tag} (${count})`;
    btn.addEventListener("click", () => {
      dom.searchInput.value = tag;
      state.filters.query = tag;
      render();
    });
    dom.tagCloud.appendChild(btn);
  }
}

function renderTimeline(filtered) {
  const bucket = new Map();
  for (const spark of filtered) {
    const dateKey = spark.createdAt.slice(0, 10);
    bucket.set(dateKey, (bucket.get(dateKey) || 0) + 1);
  }

  if (bucket.size === 0) {
    dom.timeline.innerHTML = `<span class="empty-note">暂无可展示时间线</span>`;
    return;
  }

  const rows = [...bucket.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .slice(0, 10)
    .map(([date, count]) => {
      return `<div class="timeline-row"><span>${formatDate(date)}</span><strong>${count} 条</strong></div>`;
    });

  dom.timeline.innerHTML = rows.join("");
}

function renderSparkList(filtered) {
  if (filtered.length === 0) {
    dom.sparkList.innerHTML = `
      <div class="empty-state">
        没有匹配结果。试试清空筛选，或记录一条新灵感。
      </div>
    `;
    return;
  }

  dom.sparkList.innerHTML = "";

  for (const spark of filtered) {
    const node = dom.sparkCardTemplate.content.firstElementChild.cloneNode(true);
    node.dataset.sparkId = spark.id;

    const titleNode = node.querySelector(".spark-title");
    const timeNode = node.querySelector(".spark-time");
    const bodyNode = node.querySelector(".spark-body");
    const tagsNode = node.querySelector(".spark-tags");
    const starButton = node.querySelector('button[data-action="toggleStar"]');

    titleNode.textContent = spark.title || "未命名灵感";
    timeNode.textContent = formatDateTime(spark.createdAt);
    bodyNode.textContent = spark.content;
    starButton.textContent = spark.starred ? "取消收藏" : "收藏";

    if (spark.tags.length === 0) {
      tagsNode.innerHTML = `<span class="empty-note">无标签</span>`;
    } else {
      spark.tags.forEach((tag) => {
        const tagSpan = document.createElement("span");
        tagSpan.className = "spark-tag";
        tagSpan.textContent = `#${tag}`;
        tagsNode.appendChild(tagSpan);
      });
    }

    dom.sparkList.appendChild(node);
  }
}

function renderFlashback() {
  if (state.sparks.length === 0) {
    dom.flashbackContent.textContent = "还没有可回溯的历史灵感，先记录第一条吧。";
    return;
  }

  const randomSpark = state.sparks[Math.floor(Math.random() * state.sparks.length)];
  dom.flashbackContent.innerHTML = `
    <div class="flashback-item">
      <strong>${escapeHtml(randomSpark.title || "未命名灵感")}</strong>
      <p>${escapeHtml(truncate(randomSpark.content, 180))}</p>
      <small>${formatDateTime(randomSpark.createdAt)} · ${randomSpark.tags.map((tag) => "#" + tag).join(" ") || "无标签"}</small>
    </div>
  `;
}

function getFilteredSparks() {
  const { query, rangeDays, sortBy, starOnly } = state.filters;
  const normalizedQuery = query.toLowerCase();

  const filtered = state.sparks.filter((spark) => {
    if (starOnly && !spark.starred) return false;
    if (rangeDays !== "all" && !isWithinDays(spark.createdAt, Number(rangeDays))) return false;

    if (!normalizedQuery) return true;

    const haystack = [spark.title, spark.content, spark.tags.join(" ")]
      .join(" ")
      .toLowerCase();
    return haystack.includes(normalizedQuery);
  });

  filtered.sort((a, b) => {
    if (sortBy === "newest") return b.createdAt.localeCompare(a.createdAt);
    if (sortBy === "oldest") return a.createdAt.localeCompare(b.createdAt);
    if (sortBy === "updated") return b.updatedAt.localeCompare(a.updatedAt);
    return 0;
  });

  return filtered;
}

function getLatestSpark() {
  if (state.sparks.length === 0) return null;
  return state.sparks.reduce((latest, current) => {
    return current.createdAt > latest.createdAt ? current : latest;
  });
}

function readStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => ({
        id: String(item.id || crypto.randomUUID()),
        title: String(item.title || ""),
        content: String(item.content || ""),
        tags: Array.isArray(item.tags) ? item.tags.map((tag) => String(tag)).filter(Boolean) : [],
        createdAt: String(item.createdAt || new Date().toISOString()),
        updatedAt: String(item.updatedAt || item.createdAt || new Date().toISOString()),
        starred: Boolean(item.starred),
      }))
      .filter((item) => item.content.trim().length > 0);
  } catch (error) {
    console.error("Failed to parse local storage:", error);
    return [];
  }
}

function persistStorage() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state.sparks));
}

function exportSparks() {
  const blob = new Blob([JSON.stringify(state.sparks, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `spark-vault-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function importSparks(event) {
  const file = event.target.files?.[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result || "[]"));
      if (!Array.isArray(parsed)) {
        alert("导入失败：JSON 格式不正确。");
        return;
      }

      const imported = parsed
        .map((item) => ({
          id: String(item.id || crypto.randomUUID()),
          title: String(item.title || ""),
          content: String(item.content || "").trim(),
          tags: Array.isArray(item.tags) ? parseTags(item.tags.join(",")) : [],
          createdAt: String(item.createdAt || new Date().toISOString()),
          updatedAt: String(item.updatedAt || item.createdAt || new Date().toISOString()),
          starred: Boolean(item.starred),
        }))
        .filter((item) => item.content.length > 0);

      const dedup = new Map();
      for (const spark of [...imported, ...state.sparks]) {
        dedup.set(spark.id, spark);
      }

      state.sparks = [...dedup.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      persistStorage();
      render();
      alert(`导入成功，共合并 ${imported.length} 条灵感。`);
    } catch {
      alert("导入失败：文件内容无法解析。");
    } finally {
      dom.importInput.value = "";
    }
  };
  reader.readAsText(file, "utf-8");
}

function parseTags(tagsInput) {
  return tagsInput
    .split(",")
    .map((tag) => tag.trim().toLowerCase())
    .filter((tag) => tag.length > 0)
    .slice(0, 12);
}

function isWithinDays(iso, days) {
  const now = Date.now();
  const target = new Date(iso).getTime();
  if (Number.isNaN(target)) return false;
  return now - target <= days * 24 * 60 * 60 * 1000;
}

function formatDateTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "未知时间";
  return d.toLocaleString("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatDate(value) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
}

function truncate(text, maxLen) {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen).trim()}...`;
}

function toShareText(spark) {
  const title = spark.title || "未命名灵感";
  const tags = spark.tags.length ? spark.tags.map((tag) => `#${tag}`).join(" ") : "";
  return `${title}\n${spark.content}\n${tags}`.trim();
}

function buildPromptFromSpark(spark) {
  const title = spark.title || "未命名灵感";
  const tags = spark.tags.length > 0 ? spark.tags.map((tag) => `#${tag}`).join(" ") : "无";
  const target = dom.promptTargetSelect.value;
  const tone = dom.promptToneSelect.value;
  const outputFormat = dom.promptFormatSelect.value;

  const targetGuide = PROMPT_TARGET_GUIDE[target] || PROMPT_TARGET_GUIDE.general;
  const toneGuide = PROMPT_TONE_GUIDE[tone] || PROMPT_TONE_GUIDE.professional;
  const formatGuide = PROMPT_FORMAT_GUIDE[outputFormat] || PROMPT_FORMAT_GUIDE.structured;

  return [
    "你是一个高质量的 AI 助手，请基于以下灵感进行深度扩展与落地化建议。",
    "",
    "【灵感信息】",
    `- 标题：${title}`,
    `- 内容：${spark.content}`,
    `- 标签：${tags}`,
    `- 记录时间：${formatDateTime(spark.createdAt)}`,
    "",
    "【任务目标】",
    `- 用途：${targetGuide}`,
    `- 语气：${toneGuide}`,
    `- 输出格式：${formatGuide}`,
    "",
    "【输出要求】",
    "1. 先提炼该灵感的核心问题/机会点（不超过 3 条）。",
    "2. 给出至少 3 个可执行方案，并标注优先级（高/中/低）。",
    "3. 每个方案补充：为什么可行、潜在风险、下一步行动。",
    "4. 如果信息不足，请明确列出需要我补充的关键问题。",
    "",
    "请直接输出结果，不要重复我的输入内容。",
  ].join("\n");
}

function escapeHtml(text) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
