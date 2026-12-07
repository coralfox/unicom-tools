// ==UserScript==
// @name         联通内网 - 智慧法治平台
// @namespace    http://unicom.studio/
// @version      2026-12-08.3
// @description  创新与灵感的交汇处
// @author       easterNday,coralfox
// @match        https://lawplatform.chinaunicom.cn/*
// @icon         https://unicom.studio/Unicom.svg
// @grant        GM_xmlhttpRequest
// @require      https://cdnjs.cloudflare.com/ajax/libs/crypto-js/4.2.0/crypto-js.min.js
// @require      data:application/javascript,window.LAYUI_GLOBAL=%7Bdir:'https://unpkg.com/layui@2.10.3/dist/'%7D
// @require      https://unpkg.com/layui@2.10.3/dist/layui.js
// @run-at       document-start
// @license MIT
// @downloadURL https://update.greasyfork.org/scripts/532019/%E8%81%94%E9%80%9A%E5%86%85%E7%BD%91%20-%20%E6%99%BA%E6%85%A7%E6%B3%95%E6%B2%BB%E5%B9%B3%E5%8F%B0.user.js
// @updateURL https://update.greasyfork.org/scripts/532019/%E8%81%94%E9%80%9A%E5%86%85%E7%BD%91%20-%20%E6%99%BA%E6%85%A7%E6%B3%95%E6%B2%BB%E5%B9%B3%E5%8F%B0.meta.js
// ==/UserScript==
(function () {
  "use strict";

  const PASSWORD = "lawtalkwebfront_";

  // 面板展开用的 display 值：flex（与 #lawPanel 样式表 flex column 一致）
  const PANEL_SHOW = "flex";

  // ==================== localStorage 键 ====================
  const LS = {
    auth: "law_auth",
    pageSize: "law_page_size",
    readLimitLegacy: "law_read_limit",
    maxArticles: "law_max_articles",
    targetScore: "law_target_score",
    minDelaySec: "law_min_delay_sec",
    maxDelaySec: "law_max_delay_sec",
    refreshMinutes: "law_refresh_minutes",
    runState: "law_run_state", // 运行态持久化（跨页面重载续跑），仅运行中写、正常结束删
  };

  const DEFAULTS = {
    pageSize: 50,
    maxArticles: 500,
    targetScore: 8000,
    minDelaySec: 0,
    maxDelaySec: 1,
    refreshMinutes: 5,
  };

  // 重置配置时允许删除的键（白名单：只删配置键，不碰 law_auth / law_run_state）
  const RESETTABLE = [
    LS.pageSize,
    LS.maxArticles,
    LS.targetScore,
    LS.minDelaySec,
    LS.maxDelaySec,
    LS.refreshMinutes,
  ];
  // 历史遗留的配置键（已废弃，重置时一并清理）
  const LEGACY_KEYS = [
    "law_read_limit",
    "law_points_per_like",
    "law_schedule_mode",
    "law_total_minutes",
    "law_max_per_hour",
    "law_min_delay",
    "law_max_delay",
  ];

  function loadNum(key, def) {
    const v = parseInt(localStorage.getItem(key), 10);
    return Number.isFinite(v) ? v : def;
  }

  function loadStr(key, def) {
    const v = localStorage.getItem(key);
    return v === null ? def : v;
  }

  // ==================== 状态 ====================
  const state = {
    authorization: loadStr(LS.auth, ""),
    status: "idle", // idle | running | done | stopped | error
    startedAt: 0,
    stopFlag: false,
    newLiked: 0, // 本次运行新增点赞篇数
    skippedLiked: 0, // 已点赞被跳过的篇数
    processedTotal: 0, // 本次运行真正发请求处理的篇数（isLike 跳过不计，maxArticles 用）
    targetScore: loadNum(LS.targetScore, DEFAULTS.targetScore),
    minDelaySec: loadNum(LS.minDelaySec, DEFAULTS.minDelaySec),
    maxDelaySec: loadNum(LS.maxDelaySec, DEFAULTS.maxDelaySec),
    refreshMinutes: loadNum(LS.refreshMinutes, DEFAULTS.refreshMinutes),
    pageSize: loadNum(LS.pageSize, DEFAULTS.pageSize),
    maxArticles: loadNum(LS.maxArticles, loadNum(LS.readLimitLegacy, DEFAULTS.maxArticles)),
    officialPoints: null, // { all, learn, popular } | null
    yearScore: null, // 本年度官方积分（myIntegralSum），null=未拉取/失败
    todayScore: null, // 今日官方积分（myIntegralSum，起止=今天），null=未拉取/失败
    todayBaseline: null, // 本次运行开始时的今日积分基线
    sessionGain: 0, // 本次运行已获得分数 = todayScore - todayBaseline（接口真实值）
    recentGain: [], // 最近几次刷新的每篇得分增量，用于预估剩余时间（最近3篇平均）
    lastGainRefresh: 0, // 上次刷新 sessionGain 的时间戳（30s 节流）
    lastSampleTotal: 0, // 上次采样时的 processedTotal（计算每篇得分增量用）
    restored: false, // 本次运行是否由页面重载后自动恢复
    logs: [],
    timer: null, // 界面秒级刷新计时器
  };

  // 用户信息（m_m 从 readPurview 请求 URL 解密得到）
  const userInfo = { name: "" };

  const articleStore = {
    list: new Map(),
    total: 0,
    get count() {
      return this.list.size;
    },
  };

  // ==================== 请求拦截（获取 Authorization 与 m_m）====================
  (function setupRequestInterceptor() {
    const originalOpen = XMLHttpRequest.prototype.open;
    const originalSetHeader = XMLHttpRequest.prototype.setRequestHeader;

    XMLHttpRequest.prototype.requestHeaders = {};
    XMLHttpRequest.prototype.setRequestHeader = function (name, value) {
      this.requestHeaders[name] = value;
      originalSetHeader.apply(this, arguments);
    };

    XMLHttpRequest.prototype.open = function (method, url) {
      this.addEventListener("load", function () {
        if (this.requestHeaders) {
          const authHeader =
            this.requestHeaders["Authorization"] ||
            this.requestHeaders["authorization"];
          if (authHeader && authHeader !== state.authorization) {
            state.authorization = authHeader;
            localStorage.setItem(LS.auth, authHeader);
          }
        }

        if (url.includes("readPurview") && !userInfo.name) {
          const mm = new URL(url).searchParams.get("mm");
          userInfo.name = cryptoUtils.decryptECB(atob(mm));
        }
      });

      originalOpen.apply(this, arguments);
    };
  })();

  // ==================== 加密模块（AES-ECB / PKCS7，key=lawtalkwebfront_）====================
  const cryptoUtils = {
    encryptECB: (text) => {
      const key = CryptoJS.enc.Utf8.parse(PASSWORD.padEnd(16, "\0"));
      return CryptoJS.AES.encrypt(text, key, {
        mode: CryptoJS.mode.ECB,
        padding: CryptoJS.pad.Pkcs7,
      }).toString();
    },
    decryptECB: (cipherText) => {
      const key = CryptoJS.enc.Utf8.parse(PASSWORD.padEnd(16, "\0"));
      return CryptoJS.AES.decrypt(cipherText, key, {
        mode: CryptoJS.mode.ECB,
        padding: CryptoJS.pad.Pkcs7,
      }).toString(CryptoJS.enc.Utf8);
    },
  };

  // ==================== 数据服务（文章列表，保留原逻辑）====================
  const dataService = {
    async getTotal() {
      const params = this.buildParams(1);
      const { total } = await this.fetchData(params);
      articleStore.total = total;
      return total;
    },

    async fetchPage(pageNum) {
      const params = this.buildParams(pageNum);
      const { rows } = await this.fetchData(params);
      rows.forEach((article) => {
        articleStore.list.set(article.articleId, article);
      });
      return rows;
    },

    buildParams(pageNum) {
      return {
        pageNum,
        pageSize: state.pageSize,
        sortType: 0,
        columnOne: null,
        columnTwo: null,
        readPurviewValueList: [
          "52afcdceba40421e85ae255d84611ce1",
          "c9f4122a68904299b737555e2c13858d",
          "fb9a92b14df74671840dc9c5bce47b22",
          "42",
          "4211",
          "421121998",
        ],
        readPurviewRoleTypeList: [],
        m_m: userInfo.name,
      };
    },

    async fetchData(params) {
      const mm = cryptoUtils.encryptECB(JSON.stringify(params));
      const response = await fetch(
        `https://lawplatform.chinaunicom.cn/api/legal/more/article/list?pageSize=${state.pageSize}&pageNum=${params.pageNum}`,
        {
          method: "POST",
          headers: {
            authorization: state.authorization,
            "content-type": "application/json",
          },
          body: JSON.stringify({ mm }),
        }
      );
      return response.json();
    },
  };

  // ==================== 积分服务 ====================
  const integralService = {
    // 官方总积分（每小时更新一次，滞后）
    async fetchMyPoints() {
      const mm = cryptoUtils.encryptECB(
        JSON.stringify({ m_m: userInfo.name })
      );
      const response = await fetch(
        "https://lawplatform.chinaunicom.cn/api/legal-console/integral/index/myPoints",
        {
          method: "POST",
          headers: {
            authorization: state.authorization,
            "content-type": "application/json",
          },
          body: JSON.stringify({ mm }),
        }
      );
      const data = await response.json();
      if (!data || data.code !== 200 || !data.data) {
        throw new Error("myPoints 响应异常");
      }
      return {
        all: Number(data.data.allIntegralTotalValue) || 0,
        learn: Number(data.data.learnLawIntegralTotalValue) || 0,
        popular: Number(data.data.popularizingLawIntegralTotalValue) || 0,
      };
    },

    // 区间积分（字段名 stratTime），返回 allIntegralTotalValue
    async fetchIntegralSum(startDate, endDate) {
      const mm = cryptoUtils.encryptECB(
        JSON.stringify({
          stratTime: startDate,
          endTime: endDate,
          integralType: "",
          m_m: userInfo.name,
        })
      );
      const response = await fetch(
        "https://lawplatform.chinaunicom.cn/api/legal-console/integral/myIntegralSum",
        {
          method: "POST",
          headers: {
            authorization: state.authorization,
            "content-type": "application/json",
          },
          body: JSON.stringify({ mm }),
        }
      );
      const data = await response.json();
      if (!data || data.code !== 200 || !data.data) {
        throw new Error("myIntegralSum 响应异常");
      }
      return Number(data.data.allIntegralTotalValue) || 0;
    },

    // 本年度积分
    async fetchYearSum() {
      const y = new Date().getFullYear();
      return this.fetchIntegralSum(`${y}-01-01`, `${y}-12-31`);
    },

    // 今日积分
    async fetchTodaySum() {
      const d = new Date();
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      return this.fetchIntegralSum(`${y}-${m}-${day}`, `${y}-${m}-${day}`);
    },
  };

  // ==================== 调度器：延迟计算（仅 interval）====================
  const scheduler = {
    // 间隔（秒）：min~max 随机，硬下限 0.2s 避免 0 秒连发
    nextDelaySec() {
      const min = state.minDelaySec;
      const max = Math.max(min, state.maxDelaySec);
      return Math.max(0.2, min + Math.random() * (max - min));
    },
  };

  // ==================== 工具函数 ====================
  function delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function truncate(s, n) {
    s = String(s || "");
    return s.length > n ? s.substring(0, n) + "…" : s;
  }

  function fmtClock(totalSec) {
    totalSec = Math.max(0, Math.floor(totalSec));
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    const mm = String(m).padStart(2, "0");
    const ss = String(s).padStart(2, "0");
    return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  // 今天日期 YYYY-MM-DD（跨天判断用）
  function todayStr() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  // ==================== 运行态持久化（跨页面重载续跑）====================
  // 每篇处理完 / sessionGain 刷新后写一次；正常结束或手动停止时删除
  function persistRunState(lastPageNum, lastArticleId) {
    if (state.status !== "running") return;
    const rs = {
      running: true,
      startedAt: state.startedAt,
      todayBaseline: state.todayBaseline,
      baselineDate: todayStr(),
      sessionGain: state.sessionGain,
      newLiked: state.newLiked,
      skippedLiked: state.skippedLiked,
      processedReal: state.processedTotal,
      recentGain: state.recentGain,
      lastArticleId: lastArticleId || null,
      lastPageNum: lastPageNum || null,
      targetScore: state.targetScore,
      maxArticles: state.maxArticles,
      minDelaySec: state.minDelaySec,
      maxDelaySec: state.maxDelaySec,
    };
    try {
      localStorage.setItem(LS.runState, JSON.stringify(rs));
    } catch (e) {
      /* 存储失败不阻塞运行 */
    }
  }

  function clearRunState() {
    try {
      localStorage.removeItem(LS.runState);
    } catch (e) {
      /* 忽略 */
    }
  }

  // ==================== UI 模块 ====================
  const ui = {
    root: null,
    body: null,
    fab: null,
    els: {},

    log(message) {
      state.logs.unshift(`[${new Date().toLocaleTimeString("zh-CN", { hour12: false })}] ${message}`);
      if (state.logs.length > 30) state.logs.length = 30;
      this.renderLog();
    },

    renderLog() {
      if (!this.els.logList) return;
      this.els.logList.innerHTML = state.logs
        .map((l) => `<div class="law-log-line">${escapeHtml(l)}</div>`)
        .join("");
    },
  };

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[c]));
  }

  // ==================== 面板构建 ====================
  function buildPanel() {
    if (document.getElementById("lawPanel")) return;

    const style = document.createElement("style");
    style.id = "lawPanelStyle";
    style.textContent = `
      #lawPanel {
        position: fixed; right: 16px; top: 80px; width: 340px;
        background: #fff; border: 1px solid #dcdfe6; border-radius: 8px;
        box-shadow: 0 6px 24px rgba(0,0,0,.18); z-index: 2147483000;
        font-family: "Microsoft YaHei", sans-serif; font-size: 13px; color: #333;
        box-sizing: border-box;
        max-height: calc(100vh - 96px);
        display: flex; flex-direction: column;
      }
      #lawPanel * { box-sizing: border-box; }
      #lawPanel .law-p-header {
        display: flex; align-items: center; justify-content: space-between;
        padding: 8px 12px; background: #ff5722; color: #fff;
        border-radius: 8px 8px 0 0; cursor: pointer; user-select: none;
        flex: 0 0 auto;
      }
      #lawPanel .law-p-title { font-weight: 700; font-size: 13px; }
      #lawPanel .law-p-collapse { border: none; background: rgba(255,255,255,.2); color: #fff; border-radius: 4px; cursor: pointer; padding: 1px 7px; font-size: 12px; }
      #lawPanel .law-p-body { padding: 8px 10px; flex: 1 1 auto; min-height: 0; max-height: none; overflow-y: auto; }
      #lawPanel fieldset {
        border: 1px solid #e5e7eb; border-radius: 6px; margin: 0 0 8px; padding: 6px 8px;
      }
      #lawPanel legend { padding: 0 5px; font-weight: 700; font-size: 12px; color: #ff5722; }
      #lawPanel .law-row { display: flex; align-items: center; justify-content: space-between; margin: 4px 0; }
      #lawPanel .law-row label { color: #666; }
      #lawPanel .law-row input[type=number], #lawPanel .law-row input[type=text] {
        width: 130px; border: 1px solid #dcdfe6; border-radius: 4px; padding: 4px 6px; font-size: 13px;
      }
      #lawPanel .law-row input:disabled { background: #f5f6f8; color: #999; }
      #lawPanel .law-radio { display: flex; gap: 12px; }
      #lawPanel .law-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 10px; }
      #lawPanel .law-cell { display: flex; flex-direction: column; gap: 2px; }
      #lawPanel .law-cell label { color: #666; font-size: 12px; }
      #lawPanel .law-cell input[type=number] {
        height: 30px; width: 100%; border: 1px solid #dcdfe6; border-radius: 4px; padding: 0 6px; font-size: 13px;
      }
      #lawPanel .law-cell input:disabled, #lawPanel .law-grid input:disabled { background: #f5f6f8; color: #999; }
      #lawPanel .law-grid-span2 { grid-column: 1 / -1; }
      #lawPanel .law-status-line { font-weight: 700; }
      #lawPanel .law-status-idle { color: #666; }
      #lawPanel .law-status-running { color: #ff5722; }
      #lawPanel .law-status-done { color: #16a34a; }
      #lawPanel .law-status-stopped { color: #ca8a04; }
      #lawPanel .law-status-error { color: #dc2626; }
      #lawPanel .law-timer { color: #888; font-variant-numeric: tabular-nums; }
      #lawPanel .law-year-line { display: flex; align-items: baseline; gap: 8px; margin: 4px 0 2px; }
      #lawPanel .law-year-num { font-size: 20px; font-weight: 700; color: #ff5722; font-variant-numeric: tabular-nums; }
      #lawPanel .law-year-target { color: #888; font-size: 12px; }
      #lawPanel .law-sub-line { color: #888; font-size: 12px; margin: 0 0 2px; font-variant-numeric: tabular-nums; }
      #lawPanel .law-official-note { color: #aaa; font-size: 11px; text-align: right; }
      #lawPanel .law-points-fail { color: #dc2626; }
      #lawPanel .law-progress-track {
        height: 12px; background: #f0f1f3; border-radius: 6px; overflow: hidden; margin: 6px 0 2px;
      }
      #lawPanel .law-progress-bar {
        height: 100%; width: 0%; background: linear-gradient(90deg, #ff8a50, #ff5722);
        border-radius: 6px; transition: width .4s ease;
      }
      #lawPanel .law-progress-done {
        background: #4caf50; transition: width .4s ease;
      }
      #lawPanel .law-num-line { font-variant-numeric: tabular-nums; }
      #lawPanel .law-remaining { color: #888; font-variant-numeric: tabular-nums; }
      #lawPanel .law-skip { color: #ca8a04; font-variant-numeric: tabular-nums; }
      #lawPanel .law-warn { color: #ca8a04; font-weight: 700; }
      #lawPanel .law-error-text { color: #dc2626; font-weight: 700; }
      #lawPanel .law-log { max-height: 120px; overflow-y: auto; background: #1f2430; color: #c9d1d9; border-radius: 4px; padding: 6px; font: 11px/1.5 Consolas, monospace; }
      #lawPanel .law-log-line { word-break: break-all; }
      #lawPanel .law-log-empty { color: #6b7280; }
      #lawPanel .law-btn-row { display: flex; gap: 8px; margin-top: 4px; flex: 0 0 auto; padding: 0 10px 8px; }
      #lawPanel .law-btn {
        flex: 1; border: none; border-radius: 5px; padding: 7px 0; font-size: 13px;
        cursor: pointer; color: #fff; font-weight: 700;
      }
      #lawPanel .law-btn:disabled { opacity: .5; cursor: not-allowed; }
      #lawPanel .law-btn-default { background: #607d8b; }
      #lawPanel .law-btn-reset { background: #909399; font-size: 12px; }
      #lawPanel .law-btn-start { background: #ff5722; }
      #lawPanel .law-btn-stop { background: #ca8a04; }
      #lawPanel .law-btn-refresh { background: #1e88e5; }
      #lawPanel .law-toggle-row { display: flex; align-items: center; justify-content: space-between; margin: 4px 0; }
      #lawPanel .law-toggle-row label { color: #666; font-size: 12px; }

      #lawFab {
        position: fixed; right: 16px; top: 80px; width: auto; height: 32px;
        padding: 0 10px; border-radius: 16px;
        background: #ff5722; color: #fff;
        display: none; align-items: center; justify-content: center;
        box-shadow: 0 4px 14px rgba(255,87,34,.45); cursor: pointer;
        font-weight: 700; font-size: 12px; white-space: nowrap;
        z-index: 2147483001;
        border: none; text-align: center; line-height: 1;
        font-family: "Microsoft YaHei", sans-serif;
      }
    `;
    document.head.appendChild(style);

    const root = document.createElement("div");
    root.id = "lawPanel";
    root.innerHTML = `
      <div class="law-p-header" id="lawCollapseBtn" title="点击折叠">
        <span class="law-p-title">智慧法治平台</span>
        <span class="law-p-collapse">—</span>
      </div>
      <div class="law-p-body">
        <fieldset>
          <legend>运行 · 积分</legend>
          <div class="law-row" style="justify-content: flex-start; gap: 10px;">
            <span id="lawStatus" class="law-status-line law-status-idle">空闲</span>
            <span id="lawTimer" class="law-timer">00:00</span>
          </div>
          <div class="law-year-line">
            <span class="law-year-num" id="lawYearScore">获取中…</span>
            <span class="law-year-target" id="lawYearTarget">目标 800</span>
          </div>
          <div class="law-sub-line" id="lawPointsSub">累计 -- · 学法 -- · 普法 --</div>
          <div class="law-official-note" id="lawPointsNote">官方 · 每小时更新</div>
        </fieldset>
        <fieldset>
          <legend>③ 刷分配置</legend>
          <div class="law-grid">
            <div class="law-cell">
              <label title="目标分数，>0 的整数">目标分数</label>
              <input type="number" id="lawTargetScore" min="1" step="1">
            </div>
            <div class="law-cell" id="lawMinDelayRow">
              <label title="最小间隔（秒）">最小间隔(秒)</label>
              <input type="number" id="lawMinDelaySec" min="0" step="1">
            </div>
            <div class="law-cell" id="lawMaxDelayRow">
              <label title="最大间隔（秒）。过短会被平台降分（实测 &lt;2s 时点赞 20→10）">最大间隔(秒)</label>
              <input type="number" id="lawMaxDelaySec" min="0" step="1">
            </div>
            <div class="law-cell">
              <label title="阅读+点赞共用上限，0=不限（安全阀）">篇数上限</label>
              <input type="number" id="lawMaxArticles" min="0" step="1">
            </div>
            <div class="law-cell">
              <label title="官方积分自动拉取间隔（分钟）">积分刷新(分钟)</label>
              <input type="number" id="lawRefreshMinutes" min="1" step="1">
            </div>
          </div>
        </fieldset>
        <fieldset>
          <legend>④ 进度</legend>
          <div class="law-progress-track"><div class="law-progress-bar" id="lawProgressBar"></div></div>
          <div class="law-row" style="justify-content: flex-start;">
            <span class="law-num-line" id="lawScoreNum">本年度 0（+本次 0）→ 目标 0</span>
          </div>
          <div class="law-row" style="justify-content: flex-start;">
            <span class="law-sub-line" id="lawTodayNum">今日 +0 · 累计 0</span>
          </div>
          <div class="law-row" style="justify-content: flex-start;">
            <span class="law-num-line" id="lawProgressNum">本次新增点赞 0 篇 · 跳过 0 篇</span>
          </div>
          <div class="law-row" style="justify-content: flex-start;">
            <span class="law-remaining" id="lawRemaining">预计剩余 --</span>
          </div>
        </fieldset>
        <fieldset>
          <legend>⑤ 日志</legend>
          <div class="law-toggle-row">
            <label>最近 30 条（最新在上）</label>
            <button id="lawLogToggle" class="law-p-collapse" style="background:#607d8b;" title="折叠/展开日志">展开</button>
          </div>
          <div class="law-log" id="lawLogList" style="max-height:36px;"><div class="law-log-empty">暂无日志</div></div>
        </fieldset>
      </div>
      <div class="law-btn-row">
        <button id="lawResetBtn" class="law-btn law-btn-reset" title="恢复所有配置为默认值（目标 8000 / 间隔 0-1s / 篇数上限 500 / 刷新 5 分钟）">重置</button>
        <button id="lawSaveBtn" class="law-btn law-btn-default" title="保存当前配置到 localStorage">保存配置</button>
        <button id="lawRunBtn" class="law-btn law-btn-start" title="开始刷分（串行逐篇）">开始</button>
        <button id="lawRefreshBtn" class="law-btn law-btn-refresh" title="立即拉取一次官方积分">拉取积分</button>
      </div>
    `;
    (document.body || document.documentElement).appendChild(root);

    const fab = document.createElement("button");
    fab.id = "lawFab";
    fab.title = "智慧法治助手";
    fab.textContent = "智慧法治助手";
    fab.addEventListener("click", () => {
      fab.style.display = "none";
      root.style.display = PANEL_SHOW;
    });
    root.style.display = PANEL_SHOW;
    (document.body || document.documentElement).appendChild(fab);

    ui.root = root;
    ui.fab = fab;
    ui.els = {
      status: document.getElementById("lawStatus"),
      timer: document.getElementById("lawTimer"),
      yearScore: document.getElementById("lawYearScore"),
      yearTarget: document.getElementById("lawYearTarget"),
      pointsSub: document.getElementById("lawPointsSub"),
      pointsNote: document.getElementById("lawPointsNote"),
      targetScore: document.getElementById("lawTargetScore"),
      minDelaySec: document.getElementById("lawMinDelaySec"),
      maxDelaySec: document.getElementById("lawMaxDelaySec"),
      maxArticles: document.getElementById("lawMaxArticles"),
      refreshMinutes: document.getElementById("lawRefreshMinutes"),
      progressBar: document.getElementById("lawProgressBar"),
      scoreNum: document.getElementById("lawScoreNum"),
      todayNum: document.getElementById("lawTodayNum"),
      progressNum: document.getElementById("lawProgressNum"),
      remaining: document.getElementById("lawRemaining"),
      logList: document.getElementById("lawLogList"),
      runBtn: document.getElementById("lawRunBtn"),
      saveBtn: document.getElementById("lawSaveBtn"),
      resetBtn: document.getElementById("lawResetBtn"),
      refreshBtn: document.getElementById("lawRefreshBtn"),
      logToggle: document.getElementById("lawLogToggle"),
    };

    // 初始值
    ui.els.targetScore.value = state.targetScore;
    ui.els.minDelaySec.value = state.minDelaySec;
    ui.els.maxDelaySec.value = state.maxDelaySec;
    ui.els.maxArticles.value = state.maxArticles;
    ui.els.refreshMinutes.value = state.refreshMinutes;
    ui.els.logToggle.addEventListener("click", () => {
      const box = ui.els.logList;
      if (box.style.maxHeight === "36px") {
        box.style.maxHeight = "120px";
        ui.els.logToggle.textContent = "折叠";
      } else {
        box.style.maxHeight = "36px";
        ui.els.logToggle.textContent = "展开";
      }
    });

    // 折叠
    document.getElementById("lawCollapseBtn").addEventListener("click", () => {
      root.style.display = "none";
      fab.style.display = "flex";
    });

    // 按钮
    ui.els.saveBtn.addEventListener("click", saveConfig);
    ui.els.resetBtn.addEventListener("click", resetConfig);
    ui.els.runBtn.addEventListener("click", onRunButtonClick);
    ui.els.refreshBtn.addEventListener("click", () => refreshPoints(false));

    renderStatus();
    renderProgress();
    renderIntegral();
    ui.renderLog();
  }

  // ==================== 配置读写 ====================
  function readConfigFromInputs() {
    state.targetScore = parseInt(ui.els.targetScore.value, 10);
    state.minDelaySec = parseInt(ui.els.minDelaySec.value, 10);
    state.maxDelaySec = parseInt(ui.els.maxDelaySec.value, 10);
    state.maxArticles = parseInt(ui.els.maxArticles.value, 10);
    state.refreshMinutes = parseInt(ui.els.refreshMinutes.value, 10);
    state.pageSize = state.pageSize || DEFAULTS.pageSize;
  }

  function saveConfig() {
    readConfigFromInputs();
    localStorage.setItem(LS.targetScore, state.targetScore);
    localStorage.setItem(LS.minDelaySec, state.minDelaySec);
    localStorage.setItem(LS.maxDelaySec, state.maxDelaySec);
    localStorage.setItem(LS.maxArticles, state.maxArticles);
    localStorage.setItem(LS.refreshMinutes, state.refreshMinutes);
    ui.log("配置已保存");
    // 目标分数等配置变化会影响进度区，保存后立即重绘
    renderStatus();
    renderProgress();
  }

  // 重置所有配置为默认值（运行中拒绝；不删 law_auth 认证与 law_run_state 运行态）
  function resetConfig() {
    if (state.status === "running") {
      const statusEl = ui.els.status;
      statusEl.textContent = "运行中不能重置配置，请先停止";
      statusEl.className = "law-status-line law-status-error";
      return;
    }
    // 页面重载后、自动恢复前的瞬间：status 空闲但 runState 仍在 → 允许重置，但提示运行记录保留
    const hasPendingRun = !!localStorage.getItem(LS.runState);
    if (!window.confirm("确定恢复默认配置？当前设置将被覆盖。")) return;

    // 白名单删除：只删配置键（现有 + 历史遗留），保留认证 law_auth 与运行态 law_run_state
    try {
      RESETTABLE.concat(LEGACY_KEYS).forEach((k) => localStorage.removeItem(k));
    } catch (e) {
      ui.log("重置配置删除失败: " + e.message);
    }

    // 把 DEFAULTS 写回 state 与输入框
    state.targetScore = DEFAULTS.targetScore;
    state.minDelaySec = DEFAULTS.minDelaySec;
    state.maxDelaySec = DEFAULTS.maxDelaySec;
    state.maxArticles = DEFAULTS.maxArticles;
    state.refreshMinutes = DEFAULTS.refreshMinutes;
    state.pageSize = DEFAULTS.pageSize;
    ui.els.targetScore.value = state.targetScore;
    ui.els.minDelaySec.value = state.minDelaySec;
    ui.els.maxDelaySec.value = state.maxDelaySec;
    ui.els.maxArticles.value = state.maxArticles;
    ui.els.refreshMinutes.value = state.refreshMinutes;

    renderIntegral();
    renderProgress();
    const statusEl = ui.els.status;

    // 认证缺失提示（重置本身不删 law_auth，此处只兜底 state 为空的情况）
    if (!state.authorization) {
      statusEl.textContent = "认证信息缺失，请刷新页面";
      statusEl.className = "law-status-line law-status-error";
      ui.log("认证信息缺失，请刷新页面");
      return;
    }
    statusEl.textContent = "配置已恢复默认值";
    statusEl.className = "law-status-line law-status-done";
    ui.log("配置已恢复默认值（目标 8000 / 间隔 0-1s / 篇数上限 500 / 刷新 5 分钟）");
    if (hasPendingRun) {
      ui.log("已中断的运行记录已保留，将按原配置自动恢复");
    }
  }

  // 校验，返回 { ok, warnings[] }；错误写入状态区红字
  function validateConfig() {
    const warnings = [];
    if (!(state.targetScore > 0)) return { ok: false, msg: "目标分数必须 > 0" };
    if (!(state.minDelaySec >= 0)) return { ok: false, msg: "最小间隔必须 ≥ 0 秒" };
    if (!(state.maxDelaySec >= 0)) return { ok: false, msg: "最大间隔必须 ≥ 0 秒" };
    // max < min 时自动修正为相等，不阻止启动
    if (state.maxDelaySec < state.minDelaySec) state.maxDelaySec = state.minDelaySec;
    if (state.maxDelaySec < 2) warnings.push("间隔 <2s 可能被降分（实测点赞 20→10）");
    return { ok: true, msg: "", warnings };
  }

  // ==================== 渲染 ====================
  function renderStatus() {
    const map = {
      idle: ["空闲", "law-status-idle"],
      running: ["运行中", "law-status-running"],
      done: ["已完成", "law-status-done"],
      stopped: ["已停止", "law-status-stopped"],
      error: ["出错", "law-status-error"],
    };
    const [text, cls] = map[state.status] || map.idle;
    ui.els.status.textContent = text;
    ui.els.status.className = "law-status-line " + cls;
    const running = state.status === "running";
    ui.els.runBtn.textContent = running ? "停止" : "开始";
    ui.els.runBtn.className = "law-btn " + (running ? "law-btn-stop" : "law-btn-start");
    ui.els.runBtn.title = running ? "设置停止标志，当前这篇做完后停止" : "开始刷分（串行逐篇）";
    setConfigDisabled(running);
  }

  function setConfigDisabled(disabled) {
    const inputs = ui.root.querySelectorAll(".law-p-body input");
    for (const inp of inputs) inp.disabled = disabled;
    ui.els.saveBtn.disabled = disabled;
    ui.els.resetBtn.disabled = disabled;
  }

  function renderIntegral() {
    const fmt = (n) => (n === null || n === undefined || Number.isNaN(n) ? "—" : Number(n).toLocaleString("zh-CN"));
    // 第一行：本年度积分（主显）+ 目标
    if (state.yearScore === null) {
      ui.els.yearScore.textContent = "获取失败";
      ui.els.yearScore.className = "law-year-num law-points-fail";
    } else {
      ui.els.yearScore.textContent = fmt(state.yearScore);
      ui.els.yearScore.className = "law-year-num";
    }
    ui.els.yearTarget.textContent = `目标 ${state.targetScore}`;
    // 第二行：累计 · 学法 · 普法（次显）
    if (state.officialPoints === null) {
      ui.els.pointsSub.textContent = "累计 -- · 学法 -- · 普法 --";
    } else {
      ui.els.pointsSub.textContent =
        `累计 ${fmt(state.officialPoints.all)} · 学法 ${fmt(state.officialPoints.learn)} · 普法 ${fmt(state.officialPoints.popular)}`;
    }
  }

  function renderProgress() {
    const base = state.yearScore || 0;
    // 同源：文本行与进度条共用 totalScore（年度 + 本次接口实测得分）
    const totalScore = base + state.sessionGain;
    const reached = state.targetScore > 0 && totalScore >= state.targetScore;
    const pct = state.targetScore > 0
      ? Math.min(100, (totalScore / state.targetScore) * 100)
      : 0;
    ui.els.progressBar.style.width = pct.toFixed(1) + "%";
    if (reached) {
      ui.els.progressBar.classList.add("law-progress-done");
    } else {
      ui.els.progressBar.classList.remove("law-progress-done");
    }
    ui.els.scoreNum.textContent = `本年度 ${totalScore}（+本次 ${state.sessionGain}）→ 目标 ${state.targetScore}`;
    // 今日 / 累计（ES 异步聚合可能滞后）
    ui.els.todayNum.textContent =
      `今日 +${state.todayScore === null ? "--" : state.todayScore} · 累计 ${state.officialPoints === null ? "--" : state.officialPoints.all}`;
    ui.els.progressNum.textContent = `本次新增点赞 ${state.newLiked} 篇 · 跳过 ${state.skippedLiked} 篇`;

    // 预计剩余时间：剩余分数 / 最近3篇平均每篇得分 × 平均间隔
    let remainSec = null;
    if (state.status === "running") {
      const remainScore = Math.max(0, state.targetScore - totalScore);
      const avgPerArticle = recentGainAvg();
      if (avgPerArticle > 0) {
        const avgDelaySec = (state.minDelaySec + state.maxDelaySec) / 2;
        remainSec = (remainScore / avgPerArticle) * avgDelaySec;
        ui.els.remaining.textContent = `预计剩余 ${fmtClock(remainSec)}`;
      } else {
        ui.els.remaining.textContent = "预计剩余 --";
      }
    } else {
      ui.els.remaining.textContent = "预计剩余 --";
    }
    // 折叠按钮是固定文案，不随积分变化（见 buildPanel）
  }

  // 最近刷新的每篇平均得分（最多取最近 3 个采样）
  function recentGainAvg() {
    const arr = state.recentGain;
    if (!arr.length) return 0;
    const sum = arr.reduce((a, b) => a + b, 0);
    return sum / arr.length;
  }

  // 本次运行开始时的今日积分基线（决定 sessionGain = 今日实际增加分数）
  async function refreshSessionBaseline() {
    try {
      const today = await integralService.fetchTodaySum();
      state.todayScore = today;
      state.todayBaseline = today;
      state.sessionGain = 0;
      state.recentGain = [];
      state.lastGainRefresh = Date.now();
      ui.log(`今日基线 ${today}`);
      return true;
    } catch (e) {
      state.todayBaseline = state.todayScore ?? 0;
      state.sessionGain = 0;
      ui.log("今日基线拉取失败: " + e.message);
      return false;
    }
  }

  // 刷新 sessionGain：重新拉今日合计，与基线相减即为本次实际得分；
  // 同时按本次间隔的篇数采样每篇得分，推入 recentGain（保留 3 个）用于预估剩余时间
  async function refreshSessionGain() {
    if (state.todayBaseline === null) return;
    try {
      const today = await integralService.fetchTodaySum();
      state.todayScore = today;
      const newGain = Math.max(0, today - state.todayBaseline);
      const gainDelta = newGain - state.sessionGain;
      if (gainDelta > 0 && state.processedTotal > state.lastSampleTotal) {
        const perArticle = gainDelta / (state.processedTotal - state.lastSampleTotal);
        state.recentGain.push(perArticle);
        if (state.recentGain.length > 3) state.recentGain.shift();
      }
      state.sessionGain = newGain;
      state.lastGainRefresh = Date.now();
      state.lastSampleTotal = state.processedTotal;
      ui.log(`本次实测得分 ${newGain}（今日 ${today} - 基线 ${state.todayBaseline}）`);
    } catch (e) {
      ui.log("今日合计刷新失败: " + e.message);
    }
  }

  function renderTimer() {
    if (state.status === "running" && state.startedAt) {
      ui.els.timer.textContent = fmtClock((Date.now() - state.startedAt) / 1000);
    } else {
      ui.els.timer.textContent = fmtClock(0);
    }
  }

  // ==================== 积分拉取 ====================
  async function refreshPoints(showErrorOnly) {
    // 三个接口并发拉取，任一失败不影响其他
    const [pointsRes, yearRes, todayRes] = await Promise.allSettled([
      integralService.fetchMyPoints(),
      integralService.fetchYearSum(),
      integralService.fetchTodaySum(),
    ]);
    if (pointsRes.status === "fulfilled") {
      state.officialPoints = pointsRes.value;
    } else {
      state.officialPoints = null;
      if (!showErrorOnly) ui.log("累计积分拉取失败: " + (pointsRes.reason && pointsRes.reason.message));
    }
    if (yearRes.status === "fulfilled") {
      state.yearScore = yearRes.value;
    } else {
      state.yearScore = null;
      if (!showErrorOnly) ui.log("年度积分拉取失败: " + (yearRes.reason && yearRes.reason.message));
    }
    if (todayRes.status === "fulfilled") {
      state.todayScore = todayRes.value;
    } else {
      state.todayScore = null;
      if (!showErrorOnly) ui.log("今日积分拉取失败: " + (todayRes.reason && todayRes.reason.message));
    }
    renderIntegral();
    renderProgress();
    if (!showErrorOnly && state.yearScore !== null && state.officialPoints !== null) {
      ui.log(`积分已刷新：本年度 ${state.yearScore}，今日 ${state.todayScore}，累计 ${state.officialPoints.all}`);
    }
  }

  // ==================== 阅读与点赞（保留原请求格式）====================
  async function processRead(article) {
    const mm = cryptoUtils.encryptECB(
      JSON.stringify({
        businessId: article.articleId,
        m_m: userInfo.name,
      })
    );

    await Promise.all([
      fetch(
        `https://lawplatform.chinaunicom.cn/api/legal-console/integral/checkIntegralForBrowser`,
        {
          method: "POST",
          headers: {
            authorization: state.authorization,
            "content-type": "application/json",
          },
          body: JSON.stringify({ mm }),
        }
      ),
      fetch(
        `https://lawplatform.chinaunicom.cn/api/legal/article/details/add-browse-num/${article.articleId}`,
        {
          headers: { authorization: state.authorization },
        }
      ),
    ]);
  }

  async function processLike(article) {
    const mm = cryptoUtils.encryptECB(
      JSON.stringify({
        articleId: article.articleId,
        whetherLike: 1,
        m_m: userInfo.name,
      })
    );

    const response = await fetch(
      "https://lawplatform.chinaunicom.cn/api/legal/like-detail",
      {
        method: "POST",
        headers: {
          authorization: state.authorization,
          "content-type": "application/json",
        },
        body: JSON.stringify({ mm }),
      }
    );

    const data = await response.json();
    return { isAlreadyLiked: data && data.msg === "已点赞" };
  }

  // ==================== 主调度（串行逐篇，分数驱动，支持 restore 续跑）====================
  // restore：页面重载后由 law_run_state 恢复的运行态对象；无则全新开始
  async function runScheduler(restore) {
    state.status = "running";
    state.stopFlag = false;
    state.restored = !!(restore && restore.running);

    if (state.restored) {
      // 用中断时保存的状态与配置续跑（避免用户已改配置导致语义漂移）
      state.startedAt = restore.startedAt || Date.now();
      state.newLiked = restore.newLiked || 0;
      state.skippedLiked = restore.skippedLiked || 0;
      state.processedTotal = restore.processedReal || 0;
      state.sessionGain = restore.sessionGain || 0;
      state.recentGain = Array.isArray(restore.recentGain) ? restore.recentGain.slice() : [];
      state.todayBaseline = restore.todayBaseline !== undefined ? restore.todayBaseline : null;
      state.targetScore = restore.targetScore || state.targetScore;
      state.maxArticles = restore.maxArticles !== undefined ? restore.maxArticles : state.maxArticles;
      state.minDelaySec = restore.minDelaySec !== undefined ? restore.minDelaySec : state.minDelaySec;
      state.maxDelaySec = restore.maxDelaySec !== undefined ? restore.maxDelaySec : state.maxDelaySec;
      state.lastGainRefresh = 0;
      state.lastSampleTotal = state.processedTotal;

      // 跨天：今日合计是新的一天，基线重置为当前今日合计，sessionGain 归零
      if (restore.baselineDate && restore.baselineDate !== todayStr()) {
        try {
          const today = await integralService.fetchTodaySum();
          state.todayScore = today;
          state.todayBaseline = today;
          state.sessionGain = 0;
          state.recentGain = [];
          ui.log("跨天，今日基线已重置");
        } catch (e) {
          ui.log("跨天基线重置失败: " + e.message);
        }
      }
      ui.log("按中断时的配置续跑（目标 " + state.targetScore + "，已处理 " + state.processedTotal + " 篇）");
    } else {
      state.newLiked = 0;
      state.skippedLiked = 0;
      state.processedTotal = 0;
      state.sessionGain = 0;
      state.recentGain = [];
      state.lastGainRefresh = 0;
      state.lastSampleTotal = 0;
      state.startedAt = Date.now();
    }

    state.lastGainRefresh = 0;
    renderStatus();
    renderProgress();
    renderTimer();

    try {
      if (!state.restored) {
        // 本次开始时的今日积分基线（决定 sessionGain）
        await refreshSessionBaseline();
      }

      const total = await dataService.getTotal();
      ui.log(`文章总数 ${total}，今日基线 ${state.todayBaseline}，目标分数 ${state.targetScore}`);

      // 续跑位置：从上次的 lastPageNum 开始；页内从 lastArticleId 之后继续（找不到该 id 就整页继续）
      let pageNum = state.restored && restore.lastPageNum ? restore.lastPageNum : 1;
      const skipUntilId = state.restored ? restore.lastArticleId : null;
      let skipUntil = skipUntilId;
      const totalPages = Math.max(1, Math.ceil(total / state.pageSize));

      while (!state.stopFlag) {
        // 篇数上限安全阀
        if (state.maxArticles > 0 && state.processedTotal >= state.maxArticles) {
          ui.log(`已达篇数上限 ${state.maxArticles}，停止`);
          break;
        }

        const rows = await dataService.fetchPage(pageNum);
        if (!rows || rows.length === 0) {
          ui.log("没有更多文章，提前结束");
          break;
        }

        for (const article of rows) {
          if (state.stopFlag) break;
          if (state.maxArticles > 0 && state.processedTotal >= state.maxArticles) break;

          // 恢复续跑：跳过断点（lastArticleId）及其之前的文章，找到后整页继续
          if (skipUntil) {
            if (article.articleId === skipUntil) {
              skipUntil = null;
              ui.log(`已跳过断点文章「${truncate(article.title, 20)}」，从其后继续`);
            }
            continue;
          }

          // 已赞过的文章：不延时、不阅读、不点赞，直接跳过（isLike 为空时走原流程）
          if (article.isLike) {
            state.skippedLiked++;
            ui.log(`已赞过，跳过：「${truncate(article.title, 20)}」`);
            continue;
          }

          // 阅读：不本地加分，由 sessionGain（接口实测）体现
          try {
            await processRead(article);
            ui.log(`阅读 ✓：${truncate(article.title, 20)}`);
          } catch (e) {
            ui.log(`阅读请求失败: ${e.message}`);
          }

          // 点赞：新增（非已赞）记一次
          const likeResult = await processLike(article);
          if (likeResult.isAlreadyLiked) {
            state.skippedLiked++;
            ui.log(`已赞过，跳过：「${truncate(article.title, 20)}」`);
          } else {
            state.newLiked++;
            ui.log(`点赞 ✓（新增 ${state.newLiked}）：${truncate(article.title, 20)}`);
          }
          state.processedTotal++;

          // 每 3 篇或每 30 秒刷新一次今日合计（取先到者），中间用上一次的 sessionGain 近似
          if (state.processedTotal % 3 === 0 || Date.now() - state.lastGainRefresh >= 30000) {
            await refreshSessionGain();
          }
          renderProgress();

          // 每篇处理完持久化运行态（最多丢一篇进度）
          persistRunState(pageNum, article.articleId);

          // 停止条件（主）：按分数达标 —— 年度官方值 + 本次接口实测得分 ≥ 目标
          if (state.yearScore + state.sessionGain >= state.targetScore) {
            ui.log(`已完成（达标）：本年度 ${state.yearScore} + 本次 ${state.sessionGain} ≥ 目标 ${state.targetScore}`);
            state.status = "done";
            clearRunState();
            return;
          }

          // 延时放在本篇处理完之后
          if (!state.stopFlag) {
            const waitSec = scheduler.nextDelaySec();
            ui.log(`等待 ${waitSec.toFixed(1)} 秒后处理下一篇`);
            await delay(waitSec * 1000);
          }
        }

        pageNum++;
        if (pageNum > totalPages) {
          ui.log("已翻到最后一页，文章处理完毕");
          break;
        }
      }

      if (state.status !== "done") {
        state.status = state.stopFlag ? "stopped" : "done";
        ui.log(state.stopFlag ? "已手动停止" : "结束（未达目标分数）");
      }
    } catch (e) {
      state.status = "error";
      state.stopFlag = true;
      ui.log("运行出错: " + e.message);
    } finally {
      // 无论以何种方式结束（达标/停止/上限/出错），清理运行态，防止重载后误恢复
      clearRunState();
      renderStatus();
      renderProgress();
      // 结束后马上拉一次官方积分
      await refreshPoints(false);
      state.startedAt = 0;
      renderTimer();
    }
  }

  function stopScheduler() {
    if (state.status !== "running") return;
    state.stopFlag = true;
    // 手动停止立即删除运行态，防止页面重载后误恢复
    clearRunState();
    ui.log("收到停止请求，当前这篇做完后停止");
    renderStatus();
  }

  function onRunButtonClick() {
    if (state.status === "running") {
      stopScheduler();
      return;
    }
    readConfigFromInputs();
    const v = validateConfig();
    if (!v.ok) {
      const statusEl = ui.els.status;
      statusEl.textContent = "配置错误：" + v.msg;
      statusEl.className = "law-status-line law-status-error";
      return;
    }
    // 本年度已达目标则直接提示，不启动
    const baseScore = state.yearScore || 0;
    if (baseScore >= state.targetScore) {
      const statusEl = ui.els.status;
      statusEl.textContent = `本年度已达目标（${baseScore} ≥ ${state.targetScore}），无需刷分`;
      statusEl.className = "law-status-line law-status-done";
      return;
    }
    saveConfig();
    if (v.warnings.length) {
      ui.log(v.warnings.join("；"));
      const statusEl = ui.els.status;
      statusEl.textContent = "提示: " + v.warnings.join("；");
      statusEl.className = "law-status-line law-status-stopped";
    }
    runScheduler();
  }

  // init 时检测被中断的运行态，提示并自动恢复续跑
  function maybeRestoreRun() {
    let saved = null;
    try {
      saved = JSON.parse(localStorage.getItem(LS.runState) || "null");
    } catch (e) {
      saved = null;
    }
    if (!saved || !saved.running) return;
    const msg = "检测到上次运行被页面刷新中断，3 秒后自动恢复…";
    ui.log(msg);
    const statusEl = ui.els.status;
    statusEl.textContent = msg;
    statusEl.className = "law-status-line law-status-stopped";
    setTimeout(() => runScheduler(saved), 3000);
  }

  // ==================== 初始化 ====================
  async function init() {
    await waitForUserInfo().then(() => {
      ui.log("基础信息获取完成（用户 " + (userInfo.name || "未知") + "）");
    });

    try {
      await dataService.getTotal();
    } catch (e) {
      ui.log("文章总数拉取失败: " + e.message);
    }

    buildPanel();
    document.getElementById("lawPanel").style.display = PANEL_SHOW;

    // 初次拉取官方积分
    await refreshPoints(false);

    // 检测上次运行是否被页面刷新中断：有运行态则提示并 3 秒后自动恢复续跑
    maybeRestoreRun();

    // 定时刷新积分（refreshMinutes 分钟）
    setInterval(() => {
      if (state.status !== "running") refreshPoints(true);
    }, Math.max(1, state.refreshMinutes) * 60 * 1000);

    // 秒级界面刷新（计时 + 进度）
    state.timer = setInterval(() => {
      renderTimer();
      if (state.status === "running") renderProgress();
    }, 1000);
  }

  async function waitForUserInfo() {
    return new Promise((resolve) => {
      const started = Date.now();
      const check = () => {
        if (userInfo.name && state.authorization) {
          state.ready = true;
          resolve();
        } else if (Date.now() - started > 15000) {
          resolve();
        } else {
          setTimeout(check, 500);
        }
      };
      check();
    });
  }

  window.addEventListener("load", init);
})();
