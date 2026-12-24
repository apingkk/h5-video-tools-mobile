// ==UserScript==
// @name         H5 视频工具箱（手机版）
// @namespace    https://eta.local/h5-video-tools-mobile
// @version      3.8.2
// @description  手机浏览器视频增强：接管站点播放器（MacCMS player_aaaa 直链 + hls.js）换成自带播放界面与选集、播放器手势（双击播放暂停 / 左右滑动调进度 / 上下滑动调亮度与音量 / 长按 2x / 双指缩放）、更多面板（下载 / 复制链接 / 画面比例 / 画中画）、倍速与进度记忆、媒体地址提取与下载；支持 iframe 与 Shadow DOM 里的视频；MSE/DRM 站点走控件接管；站点启用/排除可配置｜AI 生成的自用脚本
// @author       Eta (AI 生成)
// @match        *://*/*
// @run-at       document-start
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_setClipboard
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @connect      *
// @noframes
// @license      MIT
// @homepageURL  https://github.com/Apingkk/h5-video-tools-mobile
// @supportURL   https://github.com/Apingkk/h5-video-tools-mobile/issues
// ==/UserScript==

(function () {
  'use strict';

  var W = (typeof unsafeWindow !== 'undefined' && unsafeWindow) || window;
  var D = document;
  var HOST = (location.hostname || '').toLowerCase();

  var DEFAULT_ALLOW = [
    'bilibili.com', 'bilibili.tv', 'youtube.com', 'douyin.com', 'iqiyi.com', 'iq.com',
    'youku.com', 'mgtv.com', 'v.qq.com', 'weibo.com', 'acfun.cn', 'ixigua.com',
    'toutiao.com', 'miguvideo.com', 'huya.com', 'douyu.com', 'twitch.tv',
    'ted.com', 'vimeo.com', 'wetv.vip', 'viu.com', 'viu.tv',
    'mytvsuper.com', 'tvbanywherena.com', 'netflix.com', 'disneyplus.com',
    'primevideo.com', 'hbomax.com', 'max.com', 'hulu.com', 'dailymotion.com'
  ];

  function normDomain(s) {
    s = String(s || '').trim().toLowerCase();
    s = s.replace(/^[a-z]+:\/\//, '').replace(/\/.*$/, '').split(':')[0];
    s = s.replace(/^\*\./, '').replace(/^\./, '');
    return s;
  }
  function loadCfg() {
    var c = GM_getValue('h5mt_cfg_v3', null);
    var migrated = false;
    if (!c || typeof c !== 'object') {
      var old = GM_getValue('h5mt_cfg_v2', null) || GM_getValue('h5mt_cfg_v1', null);
      c = (old && typeof old === 'object') ? old : null;
      migrated = true;
    }
    if (!c) c = {};
    if (migrated) { c.ball = false; c.skin = false; } // v3 默认接管站点播放器，不再叠加悬浮控件
    if (!Array.isArray(c.allow)) c.allow = [];
    if (!Array.isArray(c.deny)) c.deny = [];
    if (typeof c.rate !== 'number' || !isFinite(c.rate) || c.rate <= 0) c.rate = 1;
    if (typeof c.ball !== 'boolean') c.ball = false;
    if (typeof c.gesture !== 'boolean') c.gesture = true;
    if (typeof c.crop !== 'boolean') c.crop = false;
    if (typeof c.skin !== 'boolean') c.skin = false;
    if (typeof c.takeover !== 'boolean') c.takeover = true;
    if (typeof c.autoPlay !== 'boolean') c.autoPlay = true;
    if (typeof c.aspect !== 'string') c.aspect = 'contain';
    if (!c.ballPos || typeof c.ballPos.x !== 'number') c.ballPos = { x: -1, y: -1 };
    c.allow = c.allow.map(normDomain).filter(Boolean);
    c.deny = c.deny.map(normDomain).filter(Boolean);
    return c;
  }
  var cfg = loadCfg();
  function saveCfg() { GM_setValue('h5mt_cfg_v3', cfg); }
  (function initCfgOnce() {
    try {
      if (!GM_getValue('h5mt_cfg_v3', null)) saveCfg();
    } catch (e) {}
  })();

  function inList(host, list) {
    for (var i = 0; i < list.length; i++) {
      var d = list[i];
      if (host === d || host.slice(-(d.length + 1)) === '.' + d) return true;
    }
    return false;
  }
  function isAllowed(host) {
    if (inList(host, cfg.deny)) return false;
    if (inList(host, cfg.allow)) return true;
    return inList(host, DEFAULT_ALLOW);
  }

  function toggleCurrentSite() {
    var h = normDomain(HOST);
    if (isAllowed(HOST)) {
      cfg.deny = cfg.deny.filter(function (d) { return d !== h; });
      cfg.deny.push(h);
      cfg.allow = cfg.allow.filter(function (d) { return d !== h; });
    } else {
      cfg.deny = cfg.deny.filter(function (d) { return d !== h; });
      if (!inList(HOST, DEFAULT_ALLOW) && cfg.allow.indexOf(h) < 0) cfg.allow.push(h);
    }
    saveCfg();
    toast('已保存，即将刷新');
    setTimeout(function () { location.reload(); }, 400);
  }

  // 直接打开的视频文件类型（页面 URL 本身就是这些格式时，直接起内置播放器）
  var DIRECT_MEDIA_RE = /\.(m3u8|mpd|ts|m2ts|mp4|m4v|flv|f4v|webm|mkv|mov|avi|3gp|m4s|m4a|aac|mp3|ogg|oga|opus|flac|wav)(?:$|\?|#)/i;
  function isDirectMediaUrl(u) {
    try {
      var x = new URL(u, location.href);
      return DIRECT_MEDIA_RE.test(x.pathname + x.search);
    } catch (e) { return false; }
  }
  // 未启用站点：挂一个「在此站点启用」菜单；同时进入自动探测（页面有播放器就自动启动）
  var AUTO_START = !isAllowed(HOST) && !isDirectMediaUrl(location.href);
  if (AUTO_START) {
    try { GM_registerMenuCommand('在此站点启用「H5 视频工具箱」', toggleCurrentSite); } catch (e) {}
    try { GM_registerMenuCommand('▶ 立即在此页启动 H5 视频工具箱', function () { boot(true); }); } catch (e) {}
  }

  var BOOTED = false;
  function boot(force) {
    if (BOOTED) return;
    BOOTED = true;

  var SITE = /bilibili\.com$/.test(HOST) ? 'bilibili'
    : /youtube\.com$/.test(HOST) ? 'youtube'
    : /douyin\.com$/.test(HOST) ? 'douyin'
    : 'generic';

  /* ================== 媒体地址捕获 ================== */

  var MEDIA_RE = /\.(m3u8|mpd|mp4|flv|webm|mkv|mov|m4v|m4s|m4a|aac|mp3|ogg)$/i;
  var mediaList = [];
  var mediaSeen = {};

  function addMedia(url, label) {
    if (!url || typeof url !== 'string') return;
    if (url.indexOf('blob:') === 0 || url.indexOf('data:') === 0) return;
    var u;
    try {
      u = new URL(url, location.href);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return;
    } catch (e) { return; }
    if (!label) {
      if (!MEDIA_RE.test(u.pathname)) return;
      label = u.pathname.split('/').pop() || 'media';
      try { label = decodeURIComponent(label); } catch (e) {}
    }
    if (mediaSeen[u.href]) return;
    mediaSeen[u.href] = 1;
    mediaList.push({ url: u.href, label: label });
  }

  (function hookNet() {
    try {
      var f = W.fetch;
      if (typeof f === 'function') {
        W.fetch = function (input) {
          try { addMedia(typeof input === 'string' ? input : (input && input.url)); } catch (e) {}
          return f.apply(this, arguments);
        };
      }
    } catch (e) {}
    try {
      var XO = W.XMLHttpRequest && W.XMLHttpRequest.prototype.open;
      if (XO) {
        W.XMLHttpRequest.prototype.open = function (m, url) {
          try { addMedia(typeof url === 'string' ? url : ''); } catch (e) {}
          return XO.apply(this, arguments);
        };
      }
    } catch (e) {}
  })();

  function collectResourceEntries() {
    try {
      var list = performance.getEntriesByType('resource') || [];
      for (var i = 0; i < list.length; i++) addMedia(list[i].name);
    } catch (e) {}
  }
  function collectSiteMedia() {
    if (SITE !== 'bilibili') return;
    try {
      var pi = W.__playinfo__;
      var data = pi && pi.data;
      if (!data) return;
      var dash = data.dash;
      if (dash) {
        (dash.video || []).forEach(function (t) {
          addMedia(t.baseUrl || t.base_url || (t.backupUrl && t.backupUrl[0]) || (t.backup_url && t.backup_url[0]),
            '视频 ' + (t.height || '?') + 'P ' + (t.codecs || ''));
        });
        (dash.audio || []).forEach(function (t) {
          addMedia(t.baseUrl || t.base_url || (t.backupUrl && t.backupUrl[0]) || (t.backup_url && t.backup_url[0]),
            '音频 ' + (t.codecs || ''));
        });
      }
      (data.durl || []).forEach(function (t, i) {
        addMedia(t.url || (t.backup_url && t.backup_url[0]), '视频源 ' + (i + 1));
      });
    } catch (e) {}
  }

  function guessExt(u) {
    try {
      var p = new URL(u).pathname.toLowerCase();
      var m = p.match(/\.([a-z0-9]{2,5})$/);
      return m ? '.' + m[1] : '';
    } catch (e) { return ''; }
  }

  function downloadMedia(item) {
    if (!item) return;
    if (typeof GM_xmlhttpRequest !== 'function') {
      try { GM_setClipboard(item.url, 'text'); } catch (e) {}
      return toast('无下载接口，已复制链接');
    }
    toast('开始下载…');
    var headers = /bilibili\.com$/.test(HOST)
      ? { Referer: 'https://www.bilibili.com/', Origin: 'https://www.bilibili.com' }
      : {};
    GM_xmlhttpRequest({
      method: 'GET', url: item.url, responseType: 'blob', headers: headers,
      onload: function (res) {
        if (res.status < 200 || res.status >= 300) return toast('下载失败 HTTP ' + res.status);
        try {
          var objUrl = URL.createObjectURL(res.response);
          var a = D.createElement('a');
          var name = (item.label || 'media').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 60) + guessExt(item.url);
          a.href = objUrl;
          a.download = /\.\w{2,5}$/.test(name) ? name : name + '.mp4';
          a.style.display = 'none';
          D.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(function () { URL.revokeObjectURL(objUrl); }, 20000);
          toast('已开始下载');
        } catch (e) { toast('保存失败：' + e.message); }
      },
      onerror: function () { toast('下载失败（网络或跨域限制）'); }
    });
  }

  /* ================== 基础工具 ================== */

  var toastTimer = 0;
  function toast(msg) {
    try { console.log('[H5MT]', msg); } catch (e) {}
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.style.opacity = '1';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.style.opacity = '0'; }, 1800);
  }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function qs(sel, root) { return (root || D).querySelector(sel); }
  function fmtTime(s) {
    s = Math.floor(s || 0);
    if (s < 0) s = 0;
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
    return (h ? h + ':' : '') + (h && m < 10 ? '0' : '') + m + ':' + (r < 10 ? '0' : '') + r;
  }
  function normalizeUrl(u) {
    try {
      var x = new URL(u, location.href);
      return x.origin + x.pathname + x.search;
    } catch (e) { return String(u); }
  }

  /* ================== 视频查找（iframe / Shadow DOM） ================== */

  var video = null;
  var zoom = 1, panX = 0, panY = 0, origTransform = null;
  var webFS = false, stage = null, rotated = false, stageFsActive = false;
  var scanTick = 0;

  function lightVideos() {
    var out = [], vs = D.getElementsByTagName('video');
    for (var i = 0; i < vs.length; i++) out.push(vs[i]);
    return out;
  }

  function collectDeep(doc, out) {
    try {
      var all = doc.getElementsByTagName('*');
      var lim = Math.min(all.length, 6000);
      for (var j = 0; j < lim; j++) {
        var el = all[j];
        if (el === host) continue;
        var sr = el.shadowRoot;
        if (!sr) continue;
        var sv = sr.getElementsByTagName('video');
        for (var k = 0; k < sv.length; k++) out.push(sv[k]);
      }
    } catch (e) {}
    try {
      var ifr = doc.getElementsByTagName('iframe');
      var n = Math.min(ifr.length, 16);
      for (var i = 0; i < n; i++) {
        var idoc = null;
        try { idoc = ifr[i].contentDocument; } catch (e) {}
        if (!idoc || !idoc.documentElement) continue;
        try {
          var iv = idoc.getElementsByTagName('video');
          for (var m = 0; m < iv.length; m++) out.push(iv[m]);
        } catch (e) {}
        try { collectDeep(idoc, out); } catch (e) {}
      }
    } catch (e) {}
  }

  function videoScore(v) {
    var r;
    try { r = v.getBoundingClientRect(); } catch (e) { return 0; }
    if (r.width < 60 || r.height < 30) return 0;
    var vw = innerWidth || 1, vh = innerHeight || 1;
    if (r.bottom <= 0 || r.top >= vh || r.right <= 0 || r.left >= vw) return 0;
    var w = Math.min(r.right, vw) - Math.max(r.left, 0);
    var h = Math.min(r.bottom, vh) - Math.max(r.top, 0);
    return Math.max(0, w) * Math.max(0, h);
  }

  var missTicks = 0;
  function pickVideo() {
    var list = lightVideos();
    scanTick++;
    if (scanTick % 4 === 0 || !list.length) {
      var deep = [];
      collectDeep(D, deep);
      list = list.concat(deep);
    }
    var best = null, bs = 0;
    for (var i = 0; i < list.length; i++) {
      var s = videoScore(list[i]);
      if (s > bs) { bs = s; best = list[i]; }
    }
    if (best !== video) {
      // 旋转 / 切页瞬间尺寸会短暂为 0，连续 3 次找不到才认为视频真的没了
      if (!best && video && missTicks < 3) { missTicks++; return video; }
      missTicks = 0;
      video = best;
      if (webFS) exitWebFS();
      resetZoom();
      applyRate();
      if (video) {
        bindGestures(video);
        hideNativeControls();
        showSkin(true);
      } else {
        hideSkin();
      }
    }
    return video;
  }

  function applyRate() {
    if (!video) return;
    try { if (cfg.rate && cfg.rate !== 1) video.playbackRate = cfg.rate; } catch (e) {}
  }
  function setRate(r) {
    r = Math.max(0.25, Math.min(4, Math.round(r * 100) / 100));
    cfg.rate = r;
    saveCfg();
    if (video) { try { video.playbackRate = r; } catch (e) {} }
    if (plVideo) { try { plVideo.playbackRate = r; } catch (e) {} }
    toast(r.toFixed(2) + 'x');
    refreshDynamic();
  }

  function seekBy(n, v) {
    v = v || video;
    if (!v) return;
    try {
      var d = v.duration;
      var t = v.currentTime + n;
      if (isFinite(d) && d > 0) t = Math.max(0, Math.min(d, t));
      else t = Math.max(0, t);
      v.currentTime = t;
      toast((n > 0 ? '+' : '') + n + 's  ' + fmtTime(t));
    } catch (e) {}
  }
  function togglePlay(v) {
    v = v || video;
    if (!v) return;
    if (v.paused) {
      var p = v.play();
      if (p && p.catch) p.catch(function () {});
    } else v.pause();
  }
  function shot() {
    var v = video;
    if (!v || !v.videoWidth) return toast('无视频画面');
    try {
      var c = D.createElement('canvas');
      c.width = v.videoWidth;
      c.height = v.videoHeight;
      c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
      c.toBlob(function (blob) {
        if (!blob) return toast('截图失败（跨域限制）');
        var url = URL.createObjectURL(blob);
        var a = D.createElement('a');
        a.href = url;
        a.download = 'shot-' + Date.now() + '.png';
        a.style.display = 'none';
        D.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
        toast('已截图');
      }, 'image/png');
    } catch (e) { toast('截图失败：' + e.message); }
  }
  function togglePip(v) {
    v = v || video;
    if (!v) return;
    if (!D.pictureInPictureEnabled || !v.requestPictureInPicture) return toast('此浏览器不支持画中画');
    if (D.pictureInPictureElement) D.exitPictureInPicture().catch(function () {});
    else v.requestPictureInPicture().catch(function (e) { toast('画中画失败：' + ((e && e.message) || e)); });
  }

  var NEXT_SEL = { bilibili: '.bpx-player-ctrl-next', youtube: '.ytp-next-button' };
  function nextVideo() {
    if (pl.open && pl.eps.length) {
      var i = pl.cur < 0 ? 0 : pl.cur + 1;
      if (i < pl.eps.length) return switchEpisode(i);
    }
    if (pl.open && pl.pa && pl.pa.url_next) {
      pl.pa.url = pl.pa.url_next;
      if (pl.pa.link_next) {
        var nm = String(pl.pa.link_next).match(/\/nid\/(\d+)/);
        if (nm) pl.pa.nid = nm[1];
        pl.pa.link = pl.pa.link_next;
      }
      playUrl(pl.pa.url);
      return toast('下一集');
    }
    if (SITE === 'douyin') {
      var nx = qs('.xgplayer-next, .xgplayer-playnext, [class*="next"]');
      if (nx) { nx.click(); return; }
    }
    var sel = NEXT_SEL[SITE];
    var el = sel && qs(sel);
    if (el) el.click();
    else toast('未找到下一集按钮');
  }

  /* ================== 缩放 / 裁剪 ================== */

  function applyZoom() {
    if (!video) return;
    if (origTransform === null) origTransform = video.style.transform || '';
    if (zoom === 1 && !panX && !panY) {
      if (origTransform) video.style.setProperty('transform', origTransform, 'important');
      else video.style.removeProperty('transform');
      return;
    }
    video.style.setProperty('transform', 'translate(' + panX + 'px,' + panY + 'px) scale(' + zoom + ')', 'important');
    video.style.setProperty('transform-origin', 'center center', 'important');
  }
  function zoomBy(n) {
    zoom = Math.max(1, Math.min(4, Math.round((zoom + n) * 10) / 10));
    if (zoom === 1) { panX = 0; panY = 0; }
    applyZoom();
    toast('缩放 ' + zoom.toFixed(1) + 'x');
    refreshDynamic();
  }
  function resetZoom() {
    zoom = 1; panX = 0; panY = 0;
    if (video) {
      if (origTransform) video.style.setProperty('transform', origTransform, 'important');
      else video.style.removeProperty('transform');
    }
    origTransform = null;
  }
  function applyCrop() { D.documentElement.classList.toggle('h5mt-crop', !!cfg.crop); }

  /* ================== 顶层坐标（原始视频可能在同源 iframe 里） ================== */

  function topElement(el) {
    var doc = el && el.ownerDocument, guard = 0;
    while (doc && doc !== D && guard++ < 5) {
      var w = doc.defaultView, fe = null;
      try { fe = w && w.frameElement; } catch (e) {}
      if (!fe) break;
      el = fe;
      doc = el.ownerDocument;
    }
    return el;
  }
  function topRect(v) {
    var r;
    try { r = v.getBoundingClientRect(); } catch (e) { return null; }
    var left = r.left, top = r.top;
    var doc = v.ownerDocument, guard = 0;
    while (doc && doc !== D && guard++ < 5) {
      var w = doc.defaultView, fe = null;
      try { fe = w && w.frameElement; } catch (e) {}
      if (!fe) break;
      var fr = fe.getBoundingClientRect();
      left += fr.left;
      top += fr.top;
      doc = fe.ownerDocument;
    }
    return {
      left: left, top: top, width: r.width, height: r.height,
      right: left + r.width, bottom: top + r.height
    };
  }

  /* 播放器内控制条：隐藏原生控件（给通用站点 / 抖音换上我们自己的控件） */
  var NOC_CSS = [
    'video::-webkit-media-controls{display:none !important}',
    '.xgplayer-controls,.xgplayer-control-bar,.xgplayer-range,.xgplayer-loading{display:none !important}',
    '.dplayer-controller,.dplayer-icons,.dplayer-bar-wrap{display:none !important}',
    '.video-js .vjs-control-bar,.vjs-control-bar{display:none !important}',
    '.art-video-player .art-controls,.art-video-player .art-bottom{display:none !important}',
    '.jw-controls,.plyr__controls,.txp-controls,.iqp-control{display:none !important}'
  ].join('\n');

  function replaceNativeOn() { return SITE === 'generic' || SITE === 'douyin'; }
  function nativeBarOffset() { return SITE === 'bilibili' ? 46 : SITE === 'youtube' ? 56 : 0; }

  function hideNativeControls() {
    if (!cfg.skin) return;
    if (!replaceNativeOn() || !video) return;
    try { if (video.controls) video.controls = false; } catch (e) {}
    try {
      var doc = video.ownerDocument || D;
      if (doc && !doc.getElementById('h5mt-noc-css')) {
        var st = doc.createElement('style');
        st.id = 'h5mt-noc-css';
        st.textContent = NOC_CSS;
        (doc.head || doc.documentElement).appendChild(st);
      }
      D.documentElement.classList.add('h5mt-replace');
    } catch (e) {}
  }

  /* ================== 网页全屏（原生视频用） ================== */

  var STAGE_SEL = [
    '#bilibili-player', '.bpx-player-container', '#playerWrap',
    '#player-container-outer', '#movie_player', '#player',
    '.html5-video-player', '.xgplayer', '#video-player',
    '.art-video-player', '.dplayer', '.video-js', '.xg-video-container',
    '#pbs-mac-player-host', '.pbs-vod-player', '.mac-player'
  ];

  function findStage(v) {
    var tv = topElement(v);
    for (var i = 0; i < STAGE_SEL.length; i++) {
      var e;
      try { e = D.querySelector(STAGE_SEL[i]); } catch (err) { e = null; }
      if (e && e.contains(tv)) return e;
    }
    var el = tv, p = tv.parentElement;
    var w0 = tv.clientWidth, h0 = tv.clientHeight;
    while (p && p !== D.body && p !== D.documentElement) {
      if (Math.abs(p.clientWidth - w0) < 8 && Math.abs(p.clientHeight - h0) < 8) {
        el = p; p = p.parentElement;
      } else break;
    }
    return el;
  }
  function bumpAncestors(el) {
    var p = el.parentElement;
    while (p && p !== D.body && p !== D.documentElement) { p.classList.add('h5mt-zt'); p = p.parentElement; }
  }
  function unbumpAncestors(el) {
    var p = el.parentElement;
    while (p && p !== D.body && p !== D.documentElement) { p.classList.remove('h5mt-zt'); p = p.parentElement; }
  }
  function syncRotation() {
    if (!webFS || !stage) return;
    rotated = (innerHeight || 0) >= (innerWidth || 0);
    stage.classList.toggle('h5mt-rot', rotated);
  }
  function tryLockLandscape() {
    try {
      if (screen.orientation && screen.orientation.lock) {
        var p = screen.orientation.lock('landscape');
        if (p && p.catch) p.catch(function () {});
      }
    } catch (e) {}
  }
  function tryUnlockOrientation() {
    try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (e) {}
  }

  function enterWebFS() {
    if (pl.open) return togglePlayerFullscreen();
    if (!pickVideo()) return toast('未找到视频');
    stage = findStage(video);
    if (!stage) return;
    stage.classList.add('h5mt-stage');
    D.documentElement.classList.add('h5mt-fs');
    bumpAncestors(stage);
    webFS = true;
    syncRotation();
    tryLockLandscape();
    toast(rotated ? '网页全屏（横屏）' : '网页全屏');
  }
  function exitWebFS() {
    if (!webFS) return;
    if (stage) {
      stage.classList.remove('h5mt-stage', 'h5mt-rot');
      unbumpAncestors(stage);
    }
    D.documentElement.classList.remove('h5mt-fs');
    if (D.fullscreenElement && stage && D.fullscreenElement === stage) {
      try { D.exitFullscreen(); } catch (e) {}
    }
    webFS = false;
    stage = null;
    rotated = false;
    tryUnlockOrientation();
  }
  function toggleWebFS() { if (webFS) exitWebFS(); else enterWebFS(); }

  function toggleNativeFS() {
    if (pl.open) return togglePlayerFullscreen();
    if (D.fullscreenElement) {
      try { D.exitFullscreen(); } catch (e) {}
      if (webFS) exitWebFS();
      return;
    }
    if (webFS) { exitWebFS(); return; }
    if (!pickVideo()) return toast('未找到视频');
    enterWebFS();
    var el = stage || findStage(video);
    if (!el) return;
    var fn = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!fn) return toast('浏览器不支持全屏 API');
    try {
      var p = fn.call(el, { navigationUI: 'hide' });
      if (p && p.then) {
        p.then(tryLockLandscape, function () { toast('系统全屏不可用，已用网页全屏'); });
      }
    } catch (e) { toast('系统全屏不可用，已用网页全屏'); }
  }

  D.addEventListener('fullscreenchange', function () {
    var fe = D.fullscreenElement;
    // 全屏元素在 Shadow DOM 里时，document.fullscreenElement 返回的是影子宿主 #h5mt-host
    var hostFs = !!(fe && host && fe === host);
    if (host) host.classList.toggle('h5mt-host-fs', hostFs);
    if (playerEl) {
      var plFs = !!(fe && (fe === playerEl || hostFs || (fe.contains && fe.contains(playerEl))));
      playerEl.classList.toggle('h5mt-full', plFs);
    }
    if (webFS && stage && fe === stage) {
      stageFsActive = true;
      if (host && host.parentNode !== stage) { try { stage.appendChild(host); } catch (e) {} }
    } else {
      if (host && host.parentNode !== D.documentElement) {
        try { D.documentElement.appendChild(host); } catch (e) {}
      }
      if (!fe && stageFsActive) {
        stageFsActive = false;
        exitWebFS();
        return;
      }
    }
    if (!fe) tryUnlockOrientation();
    if (webFS) syncRotation();
  });
  var vpTimer = 0;
  function onViewportChange() {
    clearTimeout(vpTimer);
    vpTimer = setTimeout(function () {
      if (webFS) syncRotation();
      if (pl.open && anchorPlayer) anchorPlayer();
    }, 160);
  }
  window.addEventListener('resize', onViewportChange);
  window.addEventListener('orientationchange', function () { setTimeout(onViewportChange, 260); });
  var anchorRaf = 0;
  window.addEventListener('scroll', function () {
    if (!pl.open || !take.active) return;
    if (anchorRaf) return;
    anchorRaf = requestAnimationFrame(function () { anchorRaf = 0; anchorPlayer(); });
  }, true);

  /* ================== 触摸手势 ================== */

  var pinch = null;
  var lastTap = 0, lastTapX = 0, lastTapY = 0;
  var boundSet = typeof WeakSet !== 'undefined' ? new WeakSet() : null;

  function touchDist(t) {
    var dx = t[0].clientX - t[1].clientX, dy = t[0].clientY - t[1].clientY;
    return Math.sqrt(dx * dx + dy * dy) || 1;
  }
  function touchMid(t) {
    return { x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2 };
  }
  function bindGestures(v) {
    if (!v || !boundSet || boundSet.has(v)) return;
    boundSet.add(v);
    v.addEventListener('touchstart', onTouchStart, { capture: true, passive: false });
    v.addEventListener('touchmove', onTouchMove, { capture: true, passive: false });
    v.addEventListener('touchend', onTouchEnd, { capture: true, passive: false });
    v.addEventListener('touchcancel', onTouchCancel, { capture: true, passive: true });
    v.addEventListener('play', function () { if (video === v && !pl.open) showSkin(true); });
    v.addEventListener('pause', function () { if (video === v && !pl.open) showSkin(false); });
    v.addEventListener('seeking', function () { if (video === v && !pl.open) showSkin(true); });
    v.addEventListener('ended', function () { if (video === v && !pl.open) showSkin(false); });
  }
  function onTouchStart(e) {
    if (!cfg.gesture) return;
    if (e.touches.length === 2) {
      pinch = { d: touchDist(e.touches), z: zoom, px: panX, py: panY, m: touchMid(e.touches) };
      e.preventDefault();
    }
  }
  function onTouchMove(e) {
    if (!cfg.gesture || !pinch || e.touches.length !== 2) return;
    e.preventDefault();
    var d = touchDist(e.touches), m = touchMid(e.touches);
    zoom = Math.max(1, Math.min(4, Math.round(pinch.z * d / pinch.d * 100) / 100));
    var dx = m.x - pinch.m.x, dy = m.y - pinch.m.y;
    if (rotated) { var t = dx; dx = dy; dy = -t; }
    panX = pinch.px + dx;
    panY = pinch.py + dy;
    applyZoom();
  }
  var tapTimer = 0;
  function onTouchEnd(e) {
    if (e.touches.length === 0) pinch = null;
    if (e.touches.length !== 0 || e.changedTouches.length !== 1) return;
    var t = e.changedTouches[0], now = Date.now();
    var isDouble = now - lastTap < 320 && Math.abs(t.clientX - lastTapX) < 48 && Math.abs(t.clientY - lastTapY) < 48;
    if (isDouble) {
      clearTimeout(tapTimer);
      lastTap = 0;
      if (!cfg.gesture) return;
      if (SITE === 'youtube' || SITE === 'douyin') return; // 交给站点原生双击
      e.preventDefault();
      e.stopPropagation();
      handleDoubleTap(t.clientX, t.clientY);
    } else {
      lastTap = now;
      lastTapX = t.clientX;
      lastTapY = t.clientY;
      clearTimeout(tapTimer);
      tapTimer = setTimeout(toggleSkinByTap, 260); // 单击：显示/隐藏控制条
    }
  }
  function onTouchCancel() { pinch = null; }
  function handleDoubleTap(x, y) {
    if (!video) return;
    var r = video.getBoundingClientRect();
    var rel = rotated ? (y - r.top) / (r.height || 1) : (x - r.left) / (r.width || 1);
    if (rel < 0.3) seekBy(-5);
    else if (rel > 0.7) seekBy(5);
    else toggleWebFS();
  }

  /* ================== MacCMS player_aaaa / 选集 ================== */

  // MacCMS 的 url 可能是混淆过的：encrypt=1 base64，encrypt=2 base64 后再 urlencode
  function decodePlayUrl(u) {
    if (!u || typeof u !== 'string') return u;
    u = u.trim();
    if (/^https?:\/\//i.test(u)) return u;
    var tries = [];
    try {
      var b = u.replace(/-/g, '+').replace(/_/g, '/').replace(/\s+/g, '');
      while (b.length % 4) b += '=';
      var d = atob(b);
      tries.push(d);
      if (d.indexOf('%') >= 0) {
        try { tries.push(decodeURIComponent(d)); } catch (e) {}
      }
    } catch (e) {}
    try { tries.push(decodeURIComponent(u)); } catch (e) {}
    try { var rv = u.split('').reverse().join(''); if (/^https?:\/\//i.test(rv)) tries.push(rv); } catch (e) {}
    for (var i = 0; i < tries.length; i++) {
      var t = tries[i];
      if (/^https?:\/\//i.test(t)) return t;
      try {
        var b2 = t.replace(/-/g, '+').replace(/_/g, '/');
        while (b2.length % 4) b2 += '=';
        var d2 = atob(b2);
        if (d2.indexOf('%') >= 0) d2 = decodeURIComponent(d2);
        if (/^https?:\/\//i.test(d2)) return d2;
      } catch (e) {}
    }
    return u;
  }
  function fixPa(pa) {
    if (!pa || typeof pa !== 'object') return pa;
    if (pa.url) pa.url = decodePlayUrl(pa.url);
    if (pa.url_next) pa.url_next = decodePlayUrl(pa.url_next);
    return pa;
  }
  function macInfo() {
    try {
      var pa = W.player_aaaa || W.player_data;
      if (pa && pa.url) return fixPa(pa);
    } catch (e) {}
    return null;
  }
  function scanObject(html, start) {
    var depth = 0, inStr = false, esc = false, lim = Math.min(html.length, start + 200000);
    for (var i = start; i < lim; i++) {
      var c = html.charAt(i);
      if (inStr) {
        if (esc) esc = false;
        else if (c === '\\') esc = true;
        else if (c === '"') inStr = false;
      } else if (c === '"') inStr = true;
      else if (c === '{') depth++;
      else if (c === '}') { depth--; if (depth === 0) return html.slice(start, i + 1); }
    }
    return null;
  }
  function tryJson(str) {
    if (!str) return null;
    try { return JSON.parse(str); } catch (e) {
      try { return (new Function('return (' + str + ')'))(); } catch (e2) { return null; }
    }
  }
  function parsePaFromHtml(html) {
    if (!html) return null;
    var re = /player_(?:aaaa|data)\s*=\s*(?=\{)/g, m, guard = 0;
    while ((m = re.exec(html)) && guard++ < 20) {
      var start = html.indexOf('{', m.index);
      if (start < 0) break;
      var r = tryJson(scanObject(html, start));
      if (r && r.url) return fixPa(r);
    }
    return null;
  }
  // 从 URL 里抽 (剧集 id, 线路 sid, 集 nid)，支持：
  //   /index.php/vod/play/id/259/sid/1/nid/1.html
  //   /play/10161-1-1.html                （stui 主题）
  //   /play/xxxx.html?sid=1&nid=2
  //   /vodplay/123-1-1.html
  function urlIds(href) {
    try {
      var u = new URL(href, location.href);
      var p = decodeURIComponent(u.pathname || '');
      var m;
      if ((m = p.match(/\/id\/(\d+)\/sid\/(\d+)\/nid\/(\d+)/))) {
        return { id: m[1], sid: m[2], nid: m[3] };
      }
      if ((m = p.match(/\/(?:play|vodplay|bofang)\/(\d+)[-_](\d+)[-_](\d+)(?:\.html?)?/))) {
        return { id: m[1], sid: m[2], nid: m[3] };
      }
      if ((m = p.match(/\/(?:play|vodplay|bofang)\/(\d+)(?:\.html?|\/?)$/))) {
        return { id: m[1], sid: u.searchParams.get('sid') || '', nid: u.searchParams.get('nid') || '' };
      }
      if ((m = p.match(/\/(\d+)[-_](\d+)[-_](\d+)\.html?$/))) {
        return { id: m[1], sid: m[2], nid: m[3] };
      }
      var qi = u.searchParams.get('id') || u.searchParams.get('vod_id');
      if (qi) return { id: qi, sid: u.searchParams.get('sid') || '', nid: u.searchParams.get('nid') || '' };
      return null;
    } catch (e) { return null; }
  }
  function sameCollection(href) {
    try {
      var cu = new URL(location.href), hu = new URL(href, location.href);
      if (cu.origin !== hu.origin) return false;
      var a = urlIds(location.href), b = urlIds(href);
      if (a && b && a.id && b.id) {
        if (a.id !== b.id) return false;
        if (a.sid && b.sid && a.sid !== b.sid) return false;
        return true;
      }
      // 退化：同一路径目录下，数值只差最后一段（如 /play/xxx-2.html）
      if (cu.pathname.replace(/[^\/]+$/, '') !== hu.pathname.replace(/[^\/]+$/, '')) return false;
      return /\d/.test(cu.pathname) && /\d/.test(hu.pathname);
    } catch (e) { return false; }
  }
  // 常见主题的选集容器（快路径；命中即用）
  var EP_CONTAINERS = [
    '.pbs-vod-player__eps-list a', '.pbs-vod-player__eps-item a',
    '.stui-play__list a', '.stui-content__playlist a', 'ul.stui-play__list a',
    '.stui-content__playlist', '.play-content .play-item a', '.play-item.cont a',
    '.play-item a', '.playlist a[href]', 'ul.playlist a',
    '.vod-playlist a', '.episode-list a', '.anthology a', '.playlist-content a',
    '.playlist-panel a', '.ep-list a', '.eps-list a', '.episode a', '.episodes a',
    '.juji-list a', '.juji a', '.ji-list a', '.jishu a', '.jishu-list a',
    '.vip-eps a', '.video-eps a', '.series-list a', '.series-episodes a',
    '.detail-play-list a', '.play-list a', '.playlist-box a', '.playlist-content a',
    '.episode-list__item a', '.episode-item a', '.ep-item a',
    '[class*="episode"] a', '[class*="ep-list"] a', '[class*="playlist"] a',
    '[class*="play-list"] a', '[class*="ji-list"] a', '[class*="juji"] a',
    '[class*="bofang"] a', '[class*="anthology"] a', '[class*="series"] a',
    '.mac_ulog + div a', '.bfdz a'
  ];

  function epLabelOf(a, idx) {
    var txt = (a.textContent || '').replace(/\s+/g, ' ').trim();
    if (!txt) txt = (a.getAttribute('title') || '').trim();
    if (!txt) txt = '第' + (idx + 1) + '集';
    return txt.slice(0, 32);
  }

  function looksLikeEpisode(a, href) {
    var txt = (a.textContent || '').trim();
    if (/第\s*\d+\s*[集话話期回]|^\s*(EP|Ep|ep|E|e)?\s*\d{1,4}\s*$/.test(txt)) return true;
    if (/\d/.test(href)) return true; // 集数在 URL 里（.../nid/3 或 /xxx-3.html）
    return false;
  }

  function collectEpisodes() {
    var curN = normalizeUrl(location.href);
    var curIds = urlIds(location.href);
    var out = [], seen = {};

    // 整页候选链接（排除脚本自己的 UI、导航、页脚）
    var all = [];
    try {
      var raw = D.querySelectorAll('a[href]');
      for (var i = 0; i < raw.length; i++) {
        var a = raw[i];
        if (!a || !a.href) continue;
        if (a.closest && a.closest('#h5mt-host, nav, header, footer')) continue;
        all.push(a);
      }
    } catch (e) {}

    // 已知选集容器（快路径）
    var nodes = [];
    for (var g = 0; g < EP_CONTAINERS.length; g++) {
      try {
        var ns = D.querySelectorAll(EP_CONTAINERS[g]);
        for (var k = 0; k < ns.length; k++) nodes.push(ns[k]);
      } catch (e) {}
    }

    // 目标剧集 id：优先当前 URL；否则取全页出现最多的 id（≥2 次），用来兜住没有 id 的页面
    var target = (curIds && curIds.id) ? curIds : null;
    if (!target) {
      var cnt = {}, best = null, bestN = 1;
      for (var m = 0; m < all.length; m++) {
        var id = urlIds(all[m].href);
        if (!id || !id.id) continue;
        var key = id.id;
        cnt[key] = (cnt[key] || 0) + 1;
        if (cnt[key] > bestN) { bestN = cnt[key]; best = id; }
      }
      if (best) target = best;
    }

    var sameDir = function (href) {
      try {
        var cu = new URL(location.href), hu = new URL(href, location.href);
        return cu.pathname.replace(/[^\/]+$/, '') === hu.pathname.replace(/[^\/]+$/, '');
      } catch (e) { return false; }
    };

    var classify = function (a, href) {
      var hi = urlIds(href);
      if (target && target.id) {
        if (hi && hi.id) {
          if (hi.id !== target.id) return false;
          if (target.sid && hi.sid && hi.sid !== target.sid) return false;
          return true;
        }
        // 链接本身没 id：只接受同目录 + 像集数的
        if (!sameDir(href)) return false;
        return looksLikeEpisode(a, href);
      }
      return sameCollection(href) || (sameDir(href) && looksLikeEpisode(a, href));
    };

    var push = function (a) {
      if (!a) return false;
      var href = a.href;
      if (!href) return false;
      href = String(href).split('#')[0];
      if (!href || href.indexOf('javascript:') === 0) return false;
      if (seen[href]) return false;
      if (!classify(a, href)) return false;
      seen[href] = 1;
      out.push({ href: href, label: epLabelOf(a, out.length), cur: normalizeUrl(href) === curN });
      return true;
    };

    // 选集容器优先（顺序贴近页面排版），再补整页其它同剧链接
    for (var k2 = 0; k2 < nodes.length; k2++) push(nodes[k2]);
    for (var j = 0; j < all.length; j++) push(all[j]);
    return out;
  }
  function setEpisodes(eps) {
    pl.eps = eps || [];
    pl.cur = -1;
    for (var i = 0; i < pl.eps.length; i++) if (pl.eps[i].cur) { pl.cur = i; break; }
    pl.eps.forEach(function (e, i) { e.cur = (i === pl.cur); });
  }

  function currentSid() {
    var pa = pl.pa || macInfo();
    if (pa && pa.sid != null && pa.sid !== '') return String(pa.sid);
    var ids = urlIds(location.href);
    return (ids && ids.sid) ? String(ids.sid) : '';
  }
  function isEpText(t) {
    return /第\s*\d+\s*[集话話期回]|^\s*(?:EP?|E)?\s*\d+\s*$|^\s*\d+\s*[集话話期回]?\s*$/i.test(t || '');
  }
  function cleanName(t) {
    return String(t || '').replace(/[\ue000-\uf8ff]/g, '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  }
  var NAV_TEXT = /^(上|下|前|后|上一|下一)一?[集话話期回頁页]?$|^(上集|下集|上一集|下一集|首集|末集|尾集|返回|展开|收起|倒序|正序|排序)/;
  // 把整页的同剧链接按线路(sid)分组，顺便从线路 tab 上取线路名
  function parseLines() {
    var curIds = urlIds(location.href);
    var pa = pl.pa || macInfo();
    var curId = (curIds && curIds.id) || (pa && pa.id) || '';
    var map = {}, order = [], seen = {};

    var add = function (sid, href, label, nid) {
      sid = String(sid);
      if (!map[sid]) map[sid] = { sid: sid, name: '', eps: [] };
      if (order.indexOf(sid) < 0) order.push(sid);
      if (!href) return;
      var key = sid + '|' + href;
      if (seen[key]) return;
      seen[key] = 1;
      var L = map[sid];
      L.eps.push({ href: href, label: label || ('第' + (nid || (L.eps.length + 1)) + '集'), nid: nid || 0 });
    };

    var all = [];
    try { all = D.querySelectorAll('a[href]'); } catch (e) {}
    for (var i = 0; i < all.length; i++) {
      var a = all[i];
      if (!a.href) continue;
      if (a.closest && a.closest('#h5mt-host')) continue;
      var rawHref = a.getAttribute ? (a.getAttribute('href') || '') : '';
      if (!rawHref || rawHref === '#' || rawHref.indexOf('javascript') === 0) continue;
      var ids = urlIds(a.href);
      if (!ids || !ids.sid) continue;
      if (curId && ids.id && String(ids.id) !== String(curId)) continue;
      var txt = cleanName(a.textContent);
      if (NAV_TEXT.test(txt)) continue;         // 上集/下集/展开… 不算集
      // 线路 tab 的链接（指向该线路第 1 集）只用来取线路名，不算一集
      var inTab = false;
      try { inTab = !!(a.closest && a.closest('li.tab-play, .tab-play, [class*="line-tab"], [class*="source-tab"], .play-source li, [class*="line-list"] li, [class*="route"] li')); } catch (e) {}
      if (inTab) {
        add(ids.sid, null);
        if (!map[ids.sid].name && txt && txt.length <= 10 && !isEpText(txt)) map[ids.sid].name = txt;
        continue;
      }
      var href = a.href.split('#')[0];
      add(ids.sid, href, txt, parseInt(ids.nid, 10) || 0);
      if (!map[ids.sid].name && txt && txt.length <= 10 && !isEpText(txt)) map[ids.sid].name = txt;
    }

    // 线路 tab（当前线路那条通常是 javascript:，没有 sid）
    var tabOrder = [];
    try {
      var tabs = D.querySelectorAll('li.tab-play, .tab-play, [class*="line-tab"], [class*="source-tab"], .play-source li, [class*="line-list"] li, [class*="route"] li');
      for (var t = 0; t < tabs.length; t++) {
        var el = tabs[t];
        var a2 = el.querySelector('a');
        var hp = a2 ? (a2.getAttribute('href') || '') : '';
        var tIds = (hp && hp.indexOf('javascript') < 0) ? urlIds(hp) : null;
        var ttitle = cleanName(el.getAttribute('title'));
        var name = ttitle || cleanName(el.textContent);
        name = name.replace(/\s*\d+\s*$/, '').trim();
        if (!name || name.length > 12) continue;
        var sid = (tIds && tIds.sid) ? String(tIds.sid) : currentSid();
        if (!sid) continue;
        add(sid, null);
        if (ttitle) map[sid].name = name;          // tab title 更干净，直接采用
        else if (!map[sid].name) map[sid].name = name;
        if (tabOrder.indexOf(sid) < 0) tabOrder.push(sid);
      }
    } catch (e) {}

    var finalOrder = tabOrder.slice();
    for (var o = 0; o < order.length; o++) if (finalOrder.indexOf(order[o]) < 0) finalOrder.push(order[o]);

    var lines = [];
    for (var f = 0; f < finalOrder.length; f++) {
      var L = map[finalOrder[f]];
      if (!L) continue;
      if (L.eps.length > 1) {
        var anyNid = false;
        for (var q = 0; q < L.eps.length; q++) if (L.eps[q].nid) anyNid = true;
        if (anyNid) L.eps.sort(function (x, y) { return (x.nid || 0) - (y.nid || 0); });
      }
      if (!L.name) L.name = '线路' + L.sid;
      lines.push(L);
    }
    // 当前线路没有可用集时，退而用有集数的线路
    return lines;
  }

  function lineName(sid) {
    var lines = pl.lines || [];
    for (var i = 0; i < lines.length; i++) if (String(lines[i].sid) === String(sid)) return lines[i].name;
    return '';
  }

  function applyLine(sid) {
    var lines = pl.lines || [];
    var line = null;
    for (var i = 0; i < lines.length; i++) if (String(lines[i].sid) === String(sid)) line = lines[i];
    if (!line) line = lines[0];
    if (!line) { pl.eps = []; pl.cur = -1; refreshEpsUi(); return; }
    pl.lineSid = String(line.sid);
    var curN = normalizeUrl(location.href);
    pl.eps = line.eps.map(function (e) {
      return { href: e.href, label: e.label, nid: e.nid, cur: normalizeUrl(e.href) === curN };
    });
    pl.cur = -1;
    for (var k = 0; k < pl.eps.length; k++) if (pl.eps[k].cur) { pl.cur = k; break; }
    refreshEpsUi();
  }

  function reloadPlaylist() {
    pl.lines = parseLines();
    if (!pl.lines.length) { pl.eps = []; pl.cur = -1; refreshEpsUi(); return; }
    var sid = currentSid();
    var ok = false;
    for (var i = 0; i < pl.lines.length; i++) if (String(pl.lines[i].sid) === String(sid)) ok = true;
    applyLine(ok ? sid : pl.lines[0].sid);
    var curN = normalizeUrl(location.href);
    pl.cur = -1;
    for (var k = 0; k < pl.eps.length; k++) if (normalizeUrl(pl.eps[k].href) === curN) { pl.cur = k; break; }
    pl.eps.forEach(function (e, i) { e.cur = (i === pl.cur); });
    refreshEpsUi();
  }

  function linesHtml() {
    var lines = pl.lines || [];
    if (lines.length < 2) return '';
    var h = '';
    for (var i = 0; i < lines.length; i++) {
      var L = lines[i];
      h += '<button class="h5mt-line' + (String(L.sid) === String(pl.lineSid) ? ' is-cur' : '') +
           '" data-act="line" data-sid="' + esc(L.sid) + '">' + esc(L.name) + '</button>';
    }
    return h;
  }
  function epsListHtml() {
    if (!pl.eps.length) return '<div class="h5mt-empty">未解析到选集列表</div>';
    var h = '';
    for (var i = 0; i < pl.eps.length; i++) {
      var e = pl.eps[i];
      h += '<button class="h5mt-ep' + (i === pl.cur ? ' is-cur' : '') + '" data-act="ep" data-i="' + i + '">' + esc(e.label) + '</button>';
    }
    return h;
  }
  function refreshEpsUi() {
    if (!sh) return;
    var a = sh.querySelector('.h5mt-eps-panel');
    if (a) a.innerHTML = epsListHtml();
    var b = sh.querySelector('.h5mt-pl-eps-list');
    if (b) b.innerHTML = epsListHtml();
    var lh = linesHtml();
    var cs = sh.querySelectorAll('.h5mt-lines');
    for (var i = 0; i < cs.length; i++) cs[i].innerHTML = lh;
  }
  function titleOf(pa, label) {
    var name = (pa && pa.vod_data && pa.vod_data.vod_name) || D.title || '';
    var sid = (pa && pa.sid != null) ? pa.sid : pl.lineSid;
    var ln = lineName(sid);
    if (ln) name += ' · ' + ln;
    return label ? name + ' · ' + label : name;
  }

  /* ================== 内置播放器 ================== */

  var pl = { open: false, hls: null, url: '', eps: [], cur: -1, pa: null, lines: [], lineSid: '', blobUrl: '' };
  var plVideo = null, playerEl = null, skinEl = null;
  var seekLock = 0, skinSeekLock = 0;
  var uiTimer = 0, pendingResume = null, lastSaveAt = 0, activeKey = '';

  /* ---- 播放进度记忆（同一部剧同一集） ---- */
  var PROG_KEY = 'h5mt_prog_v1';
  function loadProg() {
    var o = GM_getValue(PROG_KEY, null);
    return (o && typeof o === 'object') ? o : {};
  }
  function saveProg(o) { try { GM_setValue(PROG_KEY, o); } catch (e) {} }
  function progressKey() {
    var pa = pl.pa || macInfo();
    if (pa && (pa.id || pa.link)) {
      return HOST + '|' + (pa.id || pa.link) + '|' + (pa.sid || 0) + '|' + (pa.nid || 0);
    }
    return HOST + '|' + normalizeUrl(location.href);
  }
  function getProgress(key) {
    var o = loadProg();
    var r = o && o[key];
    if (!r || typeof r.t !== 'number' || !isFinite(r.t)) return 0;
    if (r.at && Date.now() - r.at > 1000 * 3600 * 24 * 30) return 0; // 30 天过期
    return r.t;
  }
  function saveProgress(force) {
    if (!plVideo || !pl.open || !activeKey) return;
    var now = Date.now();
    if (!force && now - lastSaveAt < 5000) return;
    var t = plVideo.currentTime, d = plVideo.duration;
    if (!isFinite(t) || t < 3) return;
    if (isFinite(d) && d > 0 && t > d - 3) return; // 片尾不存
    lastSaveAt = now;
    var k = activeKey;
    var o = loadProg();
    o[k] = { t: Math.round(t), d: isFinite(d) ? Math.round(d) : 0, at: now };
    var keys = Object.keys(o);
    if (keys.length > 300) {
      keys.sort(function (a, b) { return (o[a].at || 0) - (o[b].at || 0); });
      for (var i = 0; i < keys.length - 300; i++) delete o[keys[i]];
    }
    saveProg(o);
  }
  function clearProgress(key) {
    var o = loadProg();
    if (o[key]) { delete o[key]; saveProg(o); }
  }
  function showPlayerUi() {
    if (!playerEl) return;
    playerEl.classList.remove('h5mt-uihide');
    clearTimeout(uiTimer);
    uiTimer = setTimeout(function () {
      if (!pl.open || !plVideo) return;
      var epsBox = qs('.h5mt-pl-eps', playerEl);
      if (epsBox && !epsBox.hidden) return;
      if (moreOpen()) return;
      if (plVideo.paused) return;
      playerEl.classList.add('h5mt-uihide');
    }, 3200);
  }
  function hidePlayerUiNow() {
    clearTimeout(uiTimer);
    if (playerEl) playerEl.classList.add('h5mt-uihide');
  }
  var ICON_PIP = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M19 11h-8v6h8v-6zm4 8V5c0-1.1-.9-2-2-2H3c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h18c1.1 0 2-.9 2-2zm-2 0H3V5h18v14z"/></svg>';
  var ICON_CROP = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M17 15h2V7c0-1.1-.9-2-2-2H9v2h8v8zM7 17V1H5v4H1v2h4v10c0 1.1.9 2 2 2h10v4h2v-4h4v-2H7z"/></svg>';
  var ICON_FULL = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M3 5v4h2V5h4V3H5c-1.1 0-2 .9-2 2zm2 10H3v4c0 1.1.9 2 2 2h4v-2H5v-4zm14 2h-4v2h4c1.1 0 2-.9 2-2v-4h-2v4zM19 3h-4v2h4v4h2V5c0-1.1-.9-2-2-2z"/></svg>';

  var SHEET_MORE = '' +
    '<div class="h5mt-pl-more-hd"><span>更多</span><button data-act="pl-more-close">✕</button></div>' +
    '<div class="h5mt-mrow">' +
      '<button data-act="pl-info">当前视频信息</button>' +
    '</div>' +
    '<div class="h5mt-mrow"><span>画面比例</span></div>' +
    '<div class="h5mt-mrow">' +
      '<button data-act="pl-ar" data-ar="contain">适应</button>' +
      '<button data-act="pl-ar" data-ar="cover">裁剪铺满</button>' +
      '<button data-act="pl-ar" data-ar="fill">拉伸</button>' +
      '<button data-act="pl-ar" data-ar="169">16:9</button>' +
      '<button data-act="pl-ar" data-ar="43">4:3</button>' +
    '</div>' +
    '<div class="h5mt-mrow"><span>清晰度</span></div>' +
    '<div class="h5mt-mrow" id="h5mt-q-row"><button data-act="pl-quality">打开清晰度列表</button></div>' +
    '<div class="h5mt-mrow">' +
      '<button data-act="pl-pip">后台播放（画中画）</button>' +
    '</div>' +
    '<div class="h5mt-mrow">' +
      '<button data-act="pl-exit">退出接管（恢复站点播放器）</button>' +
    '</div>';

  var SHEET_ASPECT = '' +
    '<div class="h5mt-pl-more-hd"><span>画面比例</span><button data-act="pl-more-close">✕</button></div>' +
    '<div class="h5mt-mrow">' +
      '<button data-act="pl-ar" data-ar="contain">适应</button>' +
      '<button data-act="pl-ar" data-ar="cover">裁剪铺满</button>' +
      '<button data-act="pl-ar" data-ar="fill">拉伸</button>' +
      '<button data-act="pl-ar" data-ar="169">16:9</button>' +
      '<button data-act="pl-ar" data-ar="43">4:3</button>' +
    '</div>';

  function moreWrap() { return playerEl ? qs('.h5mt-more-wrap', playerEl) : null; }
  function moreOpen() { var w = moreWrap(); return !!(w && !w.hidden); }
  function fillMore(html) {
    var w = moreWrap();
    if (!w) return;
    var box = w.querySelector('.h5mt-pl-more');
    if (box) box.innerHTML = html;
    w.hidden = false;
    showPlayerUi();
  }
  function openMore() { fillMore(SHEET_MORE); setAspect(cfg.aspect || 'contain'); }
  function openAspect() { fillMore(SHEET_ASPECT); setAspect(cfg.aspect || 'contain'); }
  function closeMore() { var w = moreWrap(); if (w) w.hidden = true; }

  /* ================== 清晰度 ================== */

  var QUAL_TEXT = /^\s*(\d{3,4}\s*[pP]|[248]K|高清|超清|超高清|标清|標清|藍光|蓝光|原画|原畫|自動|自动|低|中|高|流畅|流暢|UHD|FHD|HD|SD)\s*$/;

  function siteQualityBtn() {
    try {
      var els = D.querySelectorAll('button, [role="button"], [tabindex], [class*="quality"], [class*="resolution"], [class*="definition"]');
      for (var i = 0; i < els.length; i++) {
        var el = els[i];
        if (el.closest && el.closest('#h5mt-host')) continue;
        var t = ((el.getAttribute && (el.getAttribute('aria-label') || el.getAttribute('title'))) || '') + ' ' + (el.textContent || '');
        t = t.replace(/\s+/g, ' ').trim();
        if (!t || t.length > 24) continue;
        if (/清晰度|清晰度|畫質|画质|quality|resolution/i.test(t)) return el;
      }
    } catch (e) {}
    return null;
  }

  function scanQualityDom() {
    var out = [], seen = [];
    var roots = [];
    try {
      roots = D.querySelectorAll('[class*="quality" i], [class*="resolution" i], [class*="definition" i], [role="menu"], [class*="gear"]');
    } catch (e) {}
    if (!roots.length) roots = [D.body];
    for (var i = 0; i < roots.length; i++) {
      var list = roots[i].querySelectorAll('button, [role="menuitem"], [role="option"], li, a, span');
      for (var j = 0; j < list.length; j++) {
        var el = list[j];
        if (seen.indexOf(el) >= 0) continue;
        seen.push(el);
        if (el.closest && el.closest('#h5mt-host')) continue;
        var t = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (!t || t.length > 12) continue;
        if (!QUAL_TEXT.test(t)) continue;
        out.push(el);
      }
    }
    return out;
  }

  var siteQOpts = [];
  function openQualitySheet() {
    // 1) 内置 hls.js 的清晰度档位
    if (pl.hls && pl.hls.levels && pl.hls.levels.length > 1) {
      var cur = pl.hls.currentLevel;
      var h = '<div class="h5mt-pl-more-hd"><span>清晰度</span><button data-act="pl-more-close">✕</button></div><div class="h5mt-mrow">';
      for (var i = 0; i < pl.hls.levels.length; i++) {
        var lv = pl.hls.levels[i];
        var hh = lv.height || (lv.attrs && lv.attrs.RESOLUTION ? parseInt(String(lv.attrs.RESOLUTION).split('x')[1], 10) : 0);
        h += '<button data-act="hls-q" data-i="' + i + '" class="' + (i === cur ? 'on' : '') + '">' + (hh ? hh + 'P' : ('清晰度 ' + (i + 1))) + '</button>';
      }
      fillMore(h + '</div>');
      return;
    }
    // 2) 站点自己的画质菜单：点开站点按钮 → 读选项 → 在我们的面板里列出来
    var btn = siteQualityBtn();
    if (!btn) return toast('未检测到清晰度选项');
    fillMore('<div class="h5mt-pl-more-hd"><span>清晰度</span><button data-act="pl-more-close">✕</button></div><div class="h5mt-empty">正在读取站点清晰度…</div>');
    try { btn.click(); } catch (e) {}
    setTimeout(function () {
      var opts = scanQualityDom();
      siteQOpts = opts;
      try { btn.click(); } catch (e) {}     // 关掉站点菜单
      var h2 = '<div class="h5mt-pl-more-hd"><span>清晰度</span><button data-act="pl-more-close">✕</button></div><div class="h5mt-mrow">';
      if (!opts.length) { h2 += '<div class="h5mt-empty">站点没有可读取的清晰度选项</div>'; }
      for (var k = 0; k < opts.length; k++) {
        var el = opts[k];
        var on = (el.classList && (el.classList.contains('on') || el.classList.contains('active') || el.classList.contains('selected'))) || el.getAttribute('aria-checked') === 'true' || el.getAttribute('aria-selected') === 'true';
        h2 += '<button data-act="site-q" data-i="' + k + '" class="' + (on ? 'on' : '') + '">' + esc((el.textContent || '').replace(/\s+/g, ' ').trim()) + '</button>';
      }
      fillMore(h2 + '</div>');
    }, 350);
  }

  /* ================== 当前视频信息 ================== */

  function guessFormat(u) {
    if (!u) return '';
    try {
      var m = String(u).split('?')[0].split('#')[0].match(/\.([a-z0-9]{2,5})$/i);
      if (m) return m[1].toUpperCase();
    } catch (e) {}
    return '';
  }

  function blobAddrOf() {
    var v = plVideo || video;
    if (!v) return '';
    var cs = v.currentSrc || v.src || '';
    return cs.indexOf('blob:') === 0 ? cs : '';
  }
  function mediaAddrOf() {
    // 优先：内置播放器实际在播的地址（直链）
    var u = pl.url || '';
    if (u && /^https?:/i.test(u)) return { url: u, src: '内置播放器直链', blob: '' };
    // 其次：video 元素自己的地址
    var v = plVideo || video;
    if (v) {
      var cs = v.currentSrc || v.src || '';
      if (/^https?:/i.test(cs)) return { url: cs, src: v === plVideo ? '播放器 video' : '站点 video', blob: '' };
      if (cs.indexOf('blob:') === 0) {
        // MSE/DRM：拿不到直链，按需求回退成当前网页地址，blob 地址另存一行
        return { url: location.href, src: '当前网页地址（页面内是 blob: MSE/DRM 流，抓不到直链）', blob: cs };
      }
    }
    // 再退：嗅探到的可播地址
    var pick = pickPlayableMedia && pickPlayableMedia();
    if (pick) return { url: pick.url, src: '嗅探到的媒体地址', blob: '' };
    // 最后：当前网页地址
    return { url: location.href, src: '当前网页地址（未抓到流地址）', blob: '' };
  }

  function collectVideoInfo() {
    var v = plVideo || video;
    var a = mediaAddrOf();
    var d = v ? v.duration : NaN;
    var t = v ? v.currentTime : 0;
    var w = v ? (v.videoWidth || 0) : 0;
    var h = v ? (v.videoHeight || 0) : 0;

    // 清晰度
    var q = '';
    try {
      if (pl.hls && pl.hls.levels && pl.hls.levels.length) {
        var lv = pl.hls.levels[pl.hls.currentLevel >= 0 ? pl.hls.currentLevel : pl.hls.loadLevel] || {};
        var lh = lv.height || (lv.attrs && lv.attrs.RESOLUTION ? parseInt(String(lv.attrs.RESOLUTION).split('x')[1], 10) : 0);
        if (lh) q = lh + 'P';
      }
    } catch (e) {}
    if (!q && h) q = h + 'P';

    // 编码 / 轨道
    var codecs = '';
    try {
      if (pl.hls && pl.hls.levels && pl.hls.levels.length) {
        var lv2 = pl.hls.levels[pl.hls.currentLevel >= 0 ? pl.hls.currentLevel : pl.hls.loadLevel] || {};
        codecs = lv2.codecSet || (lv2.attrs && lv2.attrs.CODECS) || lv2.videoCodec || '';
      }
    } catch (e) {}

    var isBlob = /^blob:/i.test((v && (v.currentSrc || v.src)) || '');
    var fmt = guessFormat(a.url);
    if (!fmt) fmt = isBlob ? 'MSE / blob（无直链）' : '未知';

    // 站点画质文案（能读到就带上）
    var siteQ = '';
    try {
      var qbtn = siteQualityBtn && siteQualityBtn();
      if (qbtn) siteQ = (qbtn.getAttribute('aria-label') || qbtn.getAttribute('title') || qbtn.textContent || '').replace(/\s+/g, ' ').trim();
    } catch (e) {}

    var mode = adopt ? '控件接管（保留站点原视频源）' : (pl.open ? '直链换源（内置播放器）' : '未接管');

    var rows = [
      ['播放地址', a.url],
      ['地址来源', a.src],
    ];
    if (a.blob) rows.push(['blob 流地址', a.blob]);
    rows = rows.concat([
      ['网页地址', location.href],
      ['视频标题', (D.title || '').trim()],
      ['清晰度', q || '未知'],
      ['分辨率', (w && h) ? (w + ' × ' + h) : '未知'],
      ['播放格式', fmt],
      ['编码', codecs || '未知'],
      ['时长', isFinite(d) && d > 0 ? fmtTime(d) : '未知'],
      ['当前进度', fmtTime(t)],
      ['倍速', (Math.round((v && v.playbackRate || 1) * 100) / 100) + 'x'],
      ['音量', v ? Math.round((v.muted ? 0 : v.volume) * 100) + '%' + (v.muted ? '（静音）' : '') : '—'],
      ['接管模式', mode],
      ['线路', lineName(pl.lineSid) || '—'],
      ['站点画质按钮', siteQ || '—'],
    ]);
    return rows;
  }

  function infoText() {
    var rows = collectVideoInfo();
    var out = [];
    for (var i = 0; i < rows.length; i++) out.push(rows[i][0] + '：' + rows[i][1]);
    return out.join('\n');
  }

  function openInfoSheet() {
    var rows = collectVideoInfo();
    var h = '<div class="h5mt-pl-more-hd"><span>当前视频信息</span><button data-act="pl-more-close">✕</button></div>';
    h += '<div class="h5mt-infolist">';
    for (var i = 0; i < rows.length; i++) {
      var k0 = rows[i][0], k = esc(k0), val = esc(rows[i][1]);
      var copyAct = '';
      if (k0 === '播放地址') copyAct = 'pl-copyaddr';
      else if (k0 === 'blob 流地址') copyAct = 'pl-copyblob';
      h += '<div class="h5mt-inforow"><span class="k">' + k + '</span><span class="v">' + val + '</span>' +
        (copyAct ? '<button class="h5mt-infocopy" data-act="' + copyAct + '">复制</button>' : '') +
        '</div>';
    }
    h += '</div>';
    h += '<div class="h5mt-mrow">' +
      '<button data-act="pl-copyinfo">复制全部信息</button>' +
      '<button data-act="pl-more-back">返回</button>' +
      '</div>';
    fillMore(h);
  }

  var qBtnChecked = 0;
  function currentResLabel() {
    var h = 0;
    try {
      if (pl.hls && pl.hls.levels && pl.hls.levels.length) {
        var idx = pl.hls.currentLevel >= 0 ? pl.hls.currentLevel : pl.hls.loadLevel;
        var lv = pl.hls.levels[idx >= 0 ? idx : 0] || {};
        h = lv.height || (lv.attrs && lv.attrs.RESOLUTION ? parseInt(String(lv.attrs.RESOLUTION).split('x')[1], 10) : 0) || 0;
      }
    } catch (e) {}
    if (!h && plVideo && plVideo.videoHeight) h = plVideo.videoHeight;
    return h ? (h + 'P') : '';
  }
  function refreshQualityBtn() {
    var qb = playerEl && qs('[data-act="pl-quality"]', playerEl);
    if (!qb) return;
    var now = Date.now();
    if (now - qBtnChecked < 1500) return;
    qBtnChecked = now;
    var label = currentResLabel();
    var hasOpts = (pl.hls && pl.hls.levels && pl.hls.levels.length > 1) || !!siteQualityBtn();
    // 有清晰度选项或已知分辨率就显示；文字用当前分辨率（拿不到时回退 HD）
    qb.hidden = !(hasOpts || label);
    var txt = label || 'HD';
    if (qb.textContent !== txt) qb.textContent = txt;
    qb.setAttribute('title', hasOpts ? '清晰度（当前 ' + txt + '）' : ('当前分辨率 ' + txt));
  }

  var HLS_CDN = [
    'https://registry.npmmirror.com/hls.js/1.5.20/files/dist/hls.min.js',
    'https://cdn.jsdelivr.net/npm/hls.js@1.5.20/dist/hls.min.js',
    'https://unpkg.com/hls.js@1.5.20/dist/hls.min.js'
  ];
  var hlsLoading = null;
  function loadHls(cb) {
    if (W.Hls) return cb(W.Hls);
    if (hlsLoading) { hlsLoading.then(cb); return; }
    hlsLoading = new Promise(function (resolve) {
      var i = 0;
      (function next() {
        if (i >= HLS_CDN.length) { hlsLoading = null; return resolve(null); }
        var s = D.createElement('script');
        s.src = HLS_CDN[i++];
        s.async = true;
        s.onload = function () { resolve(W.Hls || null); };
        s.onerror = function () { try { s.remove(); } catch (e) {} next(); };
        (D.head || D.documentElement).appendChild(s);
      })();
    });
    hlsLoading.then(cb);
  }
  function destroyHls() {
    if (pl.hls) { try { pl.hls.destroy(); } catch (e) {} pl.hls = null; }
    if (pl.blobUrl) { try { URL.revokeObjectURL(pl.blobUrl); } catch (e) {} pl.blobUrl = ''; }
  }
  // 单个 .ts 不能直接塞给 <video>，包一层 inline m3u8 让 hls.js 去拉
  function tsPlaylistBlob(tsUrl) {
    try {
      var txt = '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:60\n#EXT-X-MEDIA-SEQUENCE:0\n' +
                '#EXTINF:60,\n' + tsUrl + '\n#EXT-X-ENDLIST\n';
      var blob = new Blob([txt], { type: 'application/vnd.apple.mpegurl' });
      return URL.createObjectURL(blob);
    } catch (e) { return ''; }
  }
  function tryPlay(v) {
    try {
      var p = v.play();
      if (p && p.catch) p.catch(function (e) { toast('点 ▶ 播放（' + ((e && e.name) || '') + '）'); });
    } catch (e) {}
  }
  function playUrl(url) {
    saveProgress(true);
    pl.url = url;
    destroyHls();
    var v = plVideo;
    if (!v) return;
    try { v.pause(); } catch (e) {}
    try { v.removeAttribute('src'); v.load(); } catch (e) {}
    activeKey = progressKey();
    pendingResume = getProgress(activeKey) || null;
    if (pendingResume) toast('已载入上次进度 ' + fmtTime(pendingResume));
    showPlayerUi();
    // 单个 .ts 走 inline m3u8；.m3u8/.mpd 走 hls.js
    var srcUrl = url;
    if (/\.(ts|m2ts)(?:$|\?|#)/i.test(url)) {
      var tb = tsPlaylistBlob(url);
      if (tb) { pl.blobUrl = tb; srcUrl = tb; }
    }
    if (/m3u8/i.test(srcUrl) || /\.(ts|m2ts)(?:$|\?|#)/i.test(url)) {
      loadHls(function (Hls) {
        if (pl.url !== url) return;
        if (Hls && Hls.isSupported()) {
          try {
            var h = new Hls({ maxBufferLength: 30 });
            pl.hls = h;
            h.on(Hls.Events.MANIFEST_PARSED, function () { applyResume(); });
            h.on(Hls.Events.ERROR, function (ev, data) {
              if (data && data.fatal) {
                toast('播放出错：' + data.type + (data.details ? ' / ' + data.details : ''));
                if (data.type === 'networkError') { try { h.startLoad(); } catch (e) {} }
              }
            });
            h.loadSource(srcUrl);
            h.attachMedia(v);
          } catch (e) { toast('hls 初始化失败：' + e.message); }
        } else if (v.canPlayType('application/vnd.apple.mpegurl')) {
          v.src = srcUrl;
        } else {
          toast('m3u8 需要 hls.js（加载失败或被拦截）');
        }
        tryPlay(v);
      });
    } else {
      v.src = srcUrl;
      tryPlay(v);
    }
    updatePlayerUi();
  }
  function applyResume() {
    if (!plVideo || pendingResume == null) return;
    var t = pendingResume;
    pendingResume = null;
    try {
      if (!isFinite(plVideo.duration) || t < plVideo.duration - 3) {
        plVideo.currentTime = t;
        toast('已续播 ' + fmtTime(t));
      }
    } catch (e) {}
  }
  function rateText(r) {
    r = numberOr1(r);
    return (Math.round(r * 100) / 100) + 'x';
  }
  function updatePlayerUi() {
    if (!playerEl || !pl.open || !plVideo) return;
    var v = plVideo;
    var d = v.duration, t = v.currentTime;
    var timeEl = qs('.h5mt-pl-time', playerEl);
    if (timeEl) timeEl.textContent = fmtTime(t);
    var durEl = qs('.h5mt-pl-dur', playerEl);
    if (durEl) durEl.textContent = isFinite(d) && d > 0 ? fmtTime(d) : '--:--';
    var seek = qs('.h5mt-pl-seek', playerEl);
    if (seek && Date.now() > seekLock) {
      seek.value = isFinite(d) && d > 0 ? Math.round(t / d * 1000) : 0;
    }
    var pb = qs('[data-act="pl-play"]', playerEl);
    if (pb) pb.textContent = v.paused ? '▶' : '❚❚';
    var rb = qs('[data-act="pl-rate"]', playerEl);
    if (rb) rb.textContent = rateText(cfg.rate);
    syncVolUi();
    refreshQualityBtn();
    if (cfg.rate && Math.abs((v.playbackRate || 1) - cfg.rate) > 0.01) { try { v.playbackRate = cfg.rate; } catch (e) {} }
  }
  var VOL_ICO_ON = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M3 9v6h4l5 5V4L7 9H3z"/><path fill="currentColor" d="M16.5 12a4.5 4.5 0 00-2.5-4v8a4.5 4.5 0 002.5-4zM14 3.2v2.1a6.8 6.8 0 010 13.4v2.1a8.9 8.9 0 000-17.6z"/></svg>';
  var VOL_ICO_OFF = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M3 9v6h4l5 5V4L7 9H3z"/><path fill="currentColor" d="M21 9l-1.4-1.4-2.1 2.1-2.1-2.1L14 9l2.1 2.1L14 13.2l1.4 1.4 2.1-2.1 2.1 2.1 1.4-1.4-2.1-2.1z"/></svg>';
  function syncVolUi() {
    if (!playerEl || !plVideo) return;
    var muted = plVideo.muted || plVideo.volume === 0;
    var vv = muted ? 0 : plVideo.volume;
    var ico2 = qs('.h5mt-volh-ico', playerEl);
    if (ico2) ico2.innerHTML = muted ? VOL_ICO_OFF : VOL_ICO_ON;
    var fill2 = qs('.h5mt-volh-fill', playerEl);
    if (fill2) fill2.style.width = Math.round(vv * 100) + '%';
    var knob2 = qs('.h5mt-volh-knob', playerEl);
    if (knob2) knob2.style.left = Math.round(vv * 100) + '%';
  }
  function bindVolSlider() {
    bindVolTrack(qs('.h5mt-volh-track', playerEl), true);
  }
  function bindVolTrack(track, horizontal) {
    if (!track) return;
    var dragging = false;
    var setBy = function (x, y) {
      if (!plVideo) return;
      var r = track.getBoundingClientRect();
      var nv = horizontal ? (x - r.left) / (r.width || 1) : 1 - (y - r.top) / (r.height || 1);
      nv = Math.max(0, Math.min(1, Math.round(nv * 100) / 100));
      plVideo.volume = nv;
      plVideo.muted = nv === 0;
      syncVolUi();
      toast('音量 ' + Math.round(nv * 100) + '%');
    };
    track.addEventListener('pointerdown', function (e) {
      e.stopPropagation();
      e.preventDefault();
      dragging = true;
      try { track.setPointerCapture(e.pointerId); } catch (err) {}
      setBy(e.clientX, e.clientY);
      showPlayerUi();
    });
    track.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      e.preventDefault();
      setBy(e.clientX, e.clientY);
    });
    var end = function (e) {
      if (!dragging) return;
      dragging = false;
      try { e.preventDefault(); } catch (err) {}
    };
    track.addEventListener('pointerup', end);
    track.addEventListener('pointercancel', end);
  }
  var plZoom = 1;
  function applyPlZoom() {
    if (!plVideo) return;
    if (plZoom === 1) plVideo.style.removeProperty('transform');
    else plVideo.style.setProperty('transform', 'scale(' + plZoom + ')', 'important');
    plVideo.style.setProperty('transform-origin', 'center center', 'important');
  }
  function setAspect(mode) {
    if (!playerEl) return;
    if (['contain', 'cover', 'fill', '169', '43'].indexOf(mode) < 0) mode = 'contain';
    cfg.aspect = mode;
    saveCfg();
    playerEl.classList.remove('h5mt-ar169', 'h5mt-ar43');
    if (mode === '169') playerEl.classList.add('h5mt-ar169');
    else if (mode === '43') playerEl.classList.add('h5mt-ar43');
    if (plVideo) {
      if (mode === '169' || mode === '43') plVideo.style.removeProperty('object-fit');
      else plVideo.style.objectFit = (mode === 'cover' ? 'cover' : mode === 'fill' ? 'fill' : 'contain');
    }
    var btns = playerEl ? playerEl.querySelectorAll('[data-act="pl-ar"]') : [];
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('on', btns[i].getAttribute('data-ar') === mode);
    }
  }
  function togglePlayerFullscreen() {
    if (D.fullscreenElement) { try { D.exitFullscreen(); } catch (e) {} return; }
    if (!playerEl) return;
    var fn = playerEl.requestFullscreen || playerEl.webkitRequestFullscreen;
    if (!fn) return toast('浏览器不支持全屏 API');
    try {
      var p = fn.call(playerEl);
      if (p && p.then) p.then(tryLockLandscape, function () { toast('系统全屏不可用'); });
    } catch (e) { toast('全屏失败'); }
  }
  function pauseDeepVideos() {
    try {
      var list = [];
      collectDeep(D, list);
      var top = lightVideos();
      for (var i = 0; i < top.length; i++) list.push(top[i]);
      for (var k = 0; k < list.length; k++) {
        var v = list[k];
        if (v === plVideo) continue;
        try { if (!v.paused) v.pause(); } catch (e) {}
      }
    } catch (e) {}
  }

  /* ================== 接管站点播放器 ================== */

  var take = { active: false, stage: null, dismissed: false };
  var reopenEl = null;

  function findSiteStage() {
    var sels = ['#pbs-mac-player-host', '.pbs-vod-player__host', '.pbs-vod-player', '.mac-player'];
    for (var i = 0; i < sels.length; i++) {
      var e = null;
      try { e = D.querySelector(sels[i]); } catch (err) {}
      if (e && e.getBoundingClientRect().width > 80) return e;
    }
    if (video) {
      var st = null;
      try { st = findStage(video); } catch (err) {}
      if (st && st !== D.body && st !== D.documentElement && st.getBoundingClientRect().width > 80) return st;
    }
    // 播放器是跨域 iframe（例如 #skrplayer）：拿不到里面 video，就把 iframe 本身当舞台
    var best = null, bestScore = 0;
    try {
      var ifs = D.querySelectorAll('iframe');
      var vh = innerHeight || 640;
      for (var k = 0; k < ifs.length; k++) {
        var f = ifs[k];
        if (f.getAttribute('credentialless') !== null) continue;   // 广告位常带 credentialless
        var r = f.getBoundingClientRect();
        if (r.width < 200 || r.height < 110) continue;
        if (r.bottom < 0 || r.top > vh) continue;
        var ratio = r.width / Math.max(1, r.height);
        var hint = ((f.id || '') + ' ' + (f.className || '') + ' ' + (f.name || '')).toLowerCase();
        var isPlayerHint = /player|video|dplayer|artplayer|skr|bofang|tvplayer/.test(hint);
        if (!isPlayerHint && (ratio < 1.1 || ratio > 3)) continue;
        var score = r.width * r.height * (isPlayerHint ? 6 : 1);
        if (score > bestScore) { bestScore = score; best = f; }
      }
    } catch (e) {}
    if (best) return best;
    return null;
  }

  function anchorPlayer() {
    if (!pl.open || !playerEl) return;
    if (D.fullscreenElement === playerEl) return;
    if (playerEl.classList.contains('h5mt-full')) return;
    if (!take.active || !take.stage) return;
    if (take.stage.tagName === 'IFRAME' && take.stage._h5mtSrc) {
      try { if (take.stage.getAttribute('src') !== 'about:blank') take.stage.src = 'about:blank'; } catch (e) {}
    }
    var r = take.stage.getBoundingClientRect();
    if (r.width < 60 || r.height < 40) return;
    var vh = innerHeight || 800;
    var off = r.bottom < 40 || r.top > vh - 40;
    playerEl.style.visibility = off ? 'hidden' : 'visible';
    playerEl.style.left = Math.max(0, Math.round(r.left)) + 'px';
    playerEl.style.top = Math.max(0, Math.round(r.top)) + 'px';
    playerEl.style.width = Math.round(r.width) + 'px';
    playerEl.style.height = Math.round(r.height) + 'px';
  }

  function adoptCandidate() {
    var list = lightVideos();
    var best = null, bs = 0;
    for (var i = 0; i < list.length; i++) {
      var v = list[i];
      if (!v || v.ownerDocument !== D) continue;
      if (v.closest && v.closest('#h5mt-host')) continue;
      var r; try { r = v.getBoundingClientRect(); } catch (e) { continue; }
      if (r.width < 120 || r.height < 60) continue;
      var sc = r.width * r.height;
      if (sc > bs) { bs = sc; best = v; }
    }
    return best;
  }

  /* ---- 控件接管（adopt）：站点 video 是 blob:/MSE 流（常带 DRM），拿不到直链，
        就把站点自己的 <video> 搬进我们的播放器容器，隐藏站点播放器 UI，用我们的控件和手势 ---- */
  var adopt = null, adoptKey = '';

  function isMseVideo(v) {
    try {
      var src = v.currentSrc || v.src || '';
      if (src.indexOf('blob:') === 0) return true;
      var ms = v.srcObject;
      return !!(ms && (typeof MediaSource !== 'undefined' && (ms instanceof MediaSource)));
    } catch (e) { return false; }
  }

  function startAdopt() {
    if (!ensureHost()) return;
    if (adopt || pl.open) return;
    var v = adoptCandidate() || video;
    if (!v) return;
    if (video !== v) video = v;
    var stage = null;
    try { stage = findSiteStage() || findStage(v); } catch (e) {}
    if (!stage || stage === D.body || stage === D.documentElement) return;
    // 收紧舞台：取「刚好包住 video 的最小祖先」，避免把整块页面都 visibility:hidden
    try {
      var vr = v.getBoundingClientRect();
      var va = vr && vr.width ? vr.width * vr.height : 0;
      if (va > 0) {
        var best = null, bestArea = Infinity;
        var p1 = v.parentElement, guard = 0;
        while (p1 && p1 !== D.body && p1 !== D.documentElement && guard++ < 12) {
          var r1 = p1.getBoundingClientRect();
          var a1 = Math.max(1, r1.width * r1.height);
          if (a1 >= va * 0.9 && a1 < bestArea) { bestArea = a1; best = p1; }
          p1 = p1.parentElement;
        }
        if (best) stage = best;
      }
    } catch (e) {}

    var wasPaused = true;
    try { wasPaused = v.paused; } catch (e) {}

    adopt = { el: v, parent: v.parentNode, next: v.nextSibling, own: plVideo, prevStyle: v.getAttribute('style') || '' };
    try {
      v.classList.add('h5mt-pl-video');
      v.classList.remove('h5mt-kept');
      ['position:absolute|important', 'inset:0|important', 'width:100%|important', 'height:100%|important',
       'object-fit:contain|important', 'max-width:none|important', 'max-height:none|important',
       'transform:none|important', 'background:#000|important', 'z-index:1|important'].forEach(function (kv) {
        var parts = kv.split('|');
        var pair = parts[0].split(':');
        v.style.setProperty(pair[0], pair[1], parts[1]);
      });
      playerEl.insertBefore(v, playerEl.firstChild);
    } catch (e) { adopt = null; return; }

    if (adopt.own) adopt.own.style.display = 'none';
    plVideo = v;

    take.active = true;
    take.stage = stage;
    take.adopt = true;
    try { stage.classList.add('h5mt-taken'); } catch (e) {}

    pl.open = true;
    pl.url = '';
    pl.pa = null;
    adoptKey = progressKey();
    activeKey = adoptKey;
    pendingResume = null;
    playerEl.hidden = false;
    playerEl.classList.add('h5mt-anchored');
    closeMore();
    playerEl.style.visibility = '';
    setAspect(cfg.aspect || 'contain');
    // 能解析到选集就解析，解析不到就只做 UI 接管
    try { reloadPlaylist(); } catch (e) { pl.eps = []; pl.cur = -1; }
    var curLabel = pl.cur >= 0 ? pl.eps[pl.cur].label : '';
    var tName = (D.title || '播放中').replace(/\s*\|.*$/, '').replace(/\s+/g, ' ').trim();
    if (curLabel && tName.indexOf(curLabel) >= 0) curLabel = '';
    var tEl = qs('.h5mt-pl-title', playerEl);
    if (tEl) tEl.textContent = (curLabel ? tName + ' · ' + curLabel : tName) + ' · 控件接管';
    var epsBox = qs('.h5mt-pl-eps', playerEl);
    if (epsBox) epsBox.hidden = true;
    refreshEpsUi();
    if (reopenEl) reopenEl.hidden = true;
    anchorPlayer();
    showPlayerUi();
    updatePlayerUi();
    if (!wasPaused) {
      try { if (v.paused) { var pr = v.play(); if (pr && pr.catch) pr.catch(function () {}); } } catch (e) {}
    }
    toast(pl.eps.length ? '已接管控件（保留站点原视频源）' : '已接管控件（只换 UI）');
  }

  function stopAdopt() {
    if (!adopt) return;
    var a = adopt;
    adopt = null;
    try { a.el.classList.remove('h5mt-pl-video'); } catch (e) {}
    try { if (a.prevStyle) a.el.setAttribute('style', a.prevStyle); else a.el.removeAttribute('style'); } catch (e) {}
    try {
      if (a.parent) {
        var ref = (a.next && a.next.parentNode === a.parent) ? a.next : null;
        a.parent.insertBefore(a.el, ref);
      }
    } catch (e) {}
    plVideo = a.own || plVideo;
    if (a.own) a.own.style.display = '';
    take.adopt = false;
    pl.eps = [];
    pl.cur = -1;
    try { refreshEpsUi(); } catch (e) {}
  }

  function startTakeover(pa, stage) {
    if (!ensureHost()) return;
    pa = pa || macInfo();
    if (!pa || !pa.url) return;
    stage = stage || findSiteStage();
    if (!stage) return;
    take.active = true;
    take.stage = stage;
    stage.classList.add('h5mt-taken');
    // 跨域 iframe 播放器读不到也控不了，直接换成 about:blank 停掉它，免得和我们的声音叠在一起
    if (stage.tagName === 'IFRAME') {
      if (!stage._h5mtSrc) stage._h5mtSrc = stage.getAttribute('src') || '';
      try { if (stage.getAttribute('src') !== 'about:blank') stage.src = 'about:blank'; } catch (e) {}
    }
    pl.pa = pa;
    reloadPlaylist();
    var curLabel = pl.cur >= 0 ? pl.eps[pl.cur].label : '';
    openPlayer(pa.url, titleOf(pa, curLabel), true);
    if (reopenEl) reopenEl.hidden = true;
  }

  function stopTakeover() {
    take.active = false;
    take.dismissed = true;
    if (take.adopt) { try { stopAdopt(); } catch (e) {} take.adopt = false; }
    if (take.stage) {
      try { take.stage.classList.remove('h5mt-taken'); } catch (e) {}
      try {
        if (take.stage.tagName === 'IFRAME' && take.stage._h5mtSrc) {
          take.stage.src = take.stage._h5mtSrc;
          take.stage._h5mtSrc = '';
        }
      } catch (e) {}
    }
    take.stage = null;
    if (reopenEl) reopenEl.hidden = false;
  }

  function getPagePa() {
    var pa = macInfo();
    if (pa) return pa;
    try {
      var html = D.documentElement.innerHTML;
      if (html.indexOf('player_aaaa') >= 0 || html.indexOf('player_data') >= 0) {
        pa = parsePaFromHtml(html);
      }
    } catch (e) {}
    return pa;
  }

  var autoDirectDone = false, autoSniffDone = false, autoSniffTries = 0;
  var SNIFF_PICK_RE = /\.(m3u8|mp4|webm|mov|m4v)(?:$|\?)/i;
  // 内置播放器真正能放的直接地址（.mpd 需要 dash.js 且多数带 DRM，排除）
  var PLAYABLE_PICK_RE = /\.(m3u8|mp4|m4v|webm|mov|flv|ts|m2ts)(?:$|\?|#)/i;
  function pickPlayableMedia() {
    for (var i = 0; i < mediaList.length; i++) {
      if (PLAYABLE_PICK_RE.test(mediaList[i].url)) return mediaList[i];
    }
    return null;
  }

  function mediaNameOf(u) {
    try {
      var x = new URL(u, location.href);
      var n = x.pathname.split('/').pop() || '';
      n = decodeURIComponent(n);
      return n || x.hostname;
    } catch (e) { return ''; }
  }

  function tryAutoDirect() {
    if (!cfg.autoPlay) return;
    if (pl.open || take.active || take.dismissed) return;

    // ① 页面 URL 本身就是视频直链：直接起内置播放器
    if (isDirectMediaUrl(location.href)) {
      if (autoDirectDone) return;
      autoDirectDone = true;
      setEpisodes([]);
      openPlayer(location.href, mediaNameOf(location.href) || D.title || '直链播放');
      toast('检测到直链视频，已启动内置播放器');
      return;
    }

    // ② 嗅探到 m3u8 / mp4，且页面自己没有任何播放器（无 player_aaaa、无 <video>）
    if (autoSniffDone || video) return;
    if (getPagePa()) return;
    if (autoSniffTries++ > 24) return;   // 最多试 24 轮（约 20 秒），之后不再读 performance/资源
    collectSiteMedia();
    var pick = null;
    for (var i = 0; i < mediaList.length; i++) {
      if (SNIFF_PICK_RE.test(mediaList[i].url)) { pick = mediaList[i]; break; }
    }
    if (!pick) return;
    autoSniffDone = true;
    setEpisodes([]);
    openPlayer(pick.url, pick.label || mediaNameOf(pick.url) || D.title || '直链播放');
    toast('嗅探到视频直链，已启动内置播放器');
  }

  function tryAutoTakeover() {
    if (pl.open || take.active || take.dismissed) return;
    if (!cfg.takeover) return;
    if (SITE !== 'generic') return;   // B站 / YouTube / 抖音：保留站点原生
    // ① 优先「不换源、只换控件」：顶层文档里有能操作的 <video> ⇒ 控件接管
    var cand = adoptCandidate();
    if (cand) {
      if (video !== cand) video = cand;
      startAdopt();
      return;
    }
    // ② 没有可接管的 video（播放器在 iframe 里 / 需要换源）：退到直链换源接管
    var pa = getPagePa();
    if (pa && pa.url) {
      var stage = findSiteStage();
      if (stage) startTakeover(pa, stage);
    }
  }

  function openPlayer(url, title, anchored) {
    if (!ensureHost()) return;
    pl.open = true;
    pauseDeepVideos();
    plZoom = 1;
    if (plVideo) { plVideo.style.removeProperty('transform'); plVideo.style.removeProperty('filter'); }
    playerEl.hidden = false;
    playerEl.classList.toggle('h5mt-anchored', !!anchored);
    closeMore();
    playerEl.style.visibility = '';
    setAspect(cfg.aspect || 'contain');
    if (anchored) anchorPlayer();
    var tEl = qs('.h5mt-pl-title', playerEl);
    if (tEl) tEl.textContent = title || '';
    var epsBox = qs('.h5mt-pl-eps', playerEl);
    if (epsBox) epsBox.hidden = true;
    refreshEpsUi();
    playUrl(url);
    showPlayerUi();
  }
  function closePlayer() {
    saveProgress(true);
    activeKey = '';
    pl.open = false;
    clearTimeout(uiTimer);
    try {
      if (D.fullscreenElement && D.fullscreenElement === playerEl && D.exitFullscreen) D.exitFullscreen();
    } catch (e) {}
    if (adopt) {
      stopAdopt();
    } else {
      destroyHls();
      if (plVideo) {
        try { plVideo.pause(); } catch (e) {}
        try { plVideo.removeAttribute('src'); plVideo.load(); } catch (e) {}
        plVideo.style.removeProperty('filter');
        plVideo.style.removeProperty('transform');
      }
    }
    if (playerEl) {
      playerEl.hidden = true;
      playerEl.classList.remove('h5mt-anchored', 'h5mt-full', 'h5mt-big');
      if (host) host.classList.remove('h5mt-host-fs');
      playerEl.style.left = playerEl.style.top = playerEl.style.width = playerEl.style.height = '';
      playerEl.style.visibility = '';
      closeMore();
      var epsBox = qs('.h5mt-pl-eps', playerEl);
      if (epsBox) epsBox.hidden = true;
    }
    if (take.active) stopTakeover();
    exitWebFS();
    toast('已退出内置播放器');
  }
  function openBestPlayer() {
    if (!ensureHost()) return;
    var pa = getPagePa();
    if (pa && pa.url) {
      pl.pa = pa;
      reloadPlaylist();
      var curLabel = pl.cur >= 0 ? pl.eps[pl.cur].label : '';
      openPlayer(pa.url, titleOf(pa, curLabel));
      return;
    }
    if (video) {
      var cs = video.currentSrc || video.src || '';
      if (/^https?:/i.test(cs) && (MEDIA_RE.test(cs.split('?')[0]) || /m3u8/i.test(cs))) {
        setEpisodes([]);
        openPlayer(cs, D.title);
        return;
      }
    }
    collectResourceEntries();
    collectSiteMedia();
    var pick = pickPlayableMedia();
    if (pick) {
      setEpisodes([]);
      openPlayer(pick.url, pick.label);
      return;
    }
    if (mediaList.length) return toast('只检测到 DASH 清单(manifest.mpd)等不可播地址，内置播放器无法播放');
    toast('没找到可直链播放的地址');
  }
  function switchEpisode(i) {
    var ep = pl.eps[i];
    if (!ep) return;
    if (adopt) {
      toast('切换 ' + ep.label + '…');
      location.href = ep.href;
      return;
    }
    pl.cur = i;
    pl.eps.forEach(function (e, k) { e.cur = (k === i); });
    refreshEpsUi();
    if (normalizeUrl(ep.href) === normalizeUrl(location.href)) {
      var pa0 = pl.pa || macInfo();
      if (pa0 && pa0.url) {
        pl.pa = pa0;
        if (!pl.open) openPlayer(pa0.url, titleOf(pa0, ep.label));
        else { playUrl(pa0.url); var t0 = qs('.h5mt-pl-title', playerEl); if (t0) t0.textContent = titleOf(pa0, ep.label); }
        return;
      }
    }
    toast('载入 ' + ep.label + '…');
    fetch(ep.href, { credentials: 'include' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.text();
    }).then(function (html) {
      var pa = parsePaFromHtml(html);
      if (!pa || !pa.url) throw new Error('no url');
      pl.pa = pa;
      if (pa.sid != null && String(pa.sid) !== String(pl.lineSid)) {
        pl.lineSid = String(pa.sid);
      }
      pl.eps.forEach(function (e, k) { e.cur = (k === i); });
      pl.cur = i;
      refreshEpsUi();
      try { history.replaceState(null, '', ep.href); } catch (e) {}
      var box = qs('.h5mt-pl-eps', playerEl);
      if (box) box.hidden = true;
      if (!pl.open) openPlayer(pa.url, titleOf(pa, ep.label));
      else {
        playUrl(pa.url);
        var tEl = qs('.h5mt-pl-title', playerEl);
        if (tEl) tEl.textContent = titleOf(pa, ep.label);
      }
      toast('已切换：' + ep.label);
    }).catch(function (err) {
      try { console.warn('[h5mt] switchEpisode fail', err && (err.stack || err.message || err)); } catch (e) {}
      location.href = ep.href;
    });
  }

  /* ================== UI ================== */

  var host = null, sh = null, ballEl = null, panelEl = null, toastEl = null;
  var showMedia = false, showCfg = false, showEps = false;

  var CSS = `
  :host { all: initial; }
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  button { font-family: inherit; }
  .h5mt-ball { position: fixed; right: 10px; bottom: 130px; width: 46px; height: 46px; border-radius: 50%;
    background: rgba(28,28,30,.86); border: 1px solid rgba(255,255,255,.32); color: #fff;
    font: 16px/44px system-ui, sans-serif; text-align: center; z-index: 2147483647;
    touch-action: none; user-select: none; -webkit-user-select: none; opacity: .92; }
  .h5mt-panel { position: fixed; inset: 0; z-index: 2147483647; background: rgba(0,0,0,.5);
    display: flex; align-items: flex-end; justify-content: center; }
  .h5mt-sheet { width: 100%; max-width: 500px; max-height: 88vh; max-height: 88dvh; overflow: auto;
    background: #1b1c1f; color: #e9e9ea; border-radius: 16px 16px 0 0; padding: 12px 12px 20px;
    font: 14px/1.5 system-ui, -apple-system, sans-serif; }
  .h5mt-hd { display: flex; align-items: center; justify-content: space-between; font-weight: 600;
    font-size: 15px; margin-bottom: 8px; }
  .h5mt-row { display: flex; flex-wrap: wrap; gap: 8px; margin: 8px 0; }
  .h5mt-sheet button, .h5mt-pl button { min-height: 42px; padding: 8px 10px; border-radius: 10px;
    border: 1px solid #3a3d44; background: #2a2d33; color: #f1f1f2; font-size: 14px; flex: 1 1 30%; }
  .h5mt-sheet button:active, .h5mt-pl button:active { background: #3b4048; }
  .h5mt-sheet button[data-act=close] { flex: 0 0 auto; min-width: 42px; min-height: 34px; }
  .h5mt-val { text-align: center; padding: 6px 0; color: #9fd3ff; font-weight: 600; flex: 1 1 20%; }
  .h5mt-sub { margin-top: 10px; border-top: 1px solid #34373d; padding-top: 8px; }
  .h5mt-hint { color: #9aa0a6; font-size: 12px; margin: 6px 0 2px; }
  .h5mt-chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .h5mt-chip { display: inline-flex; align-items: center; gap: 2px; background: #2a2d33;
    border: 1px solid #3a3d44; border-radius: 20px; padding: 3px 4px 3px 10px; font-size: 12px; }
  .h5mt-chip button { min-height: 26px; width: 26px; padding: 0; border-radius: 50%; font-size: 12px; flex: 0 0 auto; }
  input { flex: 1 1 45%; min-height: 40px; padding: 6px 10px; border-radius: 10px;
    border: 1px solid #3a3d44; background: #121316; color: #eee; font-size: 14px; }
  .h5mt-eps-panel { display: grid; grid-template-columns: repeat(auto-fill, minmax(76px, 1fr)); gap: 6px; }
  .h5mt-lines { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
  .h5mt-line { flex: 0 0 auto !important; min-height: 34px !important; height: 34px; padding: 0 12px !important;
    font-size: 13px !important; white-space: nowrap; border-radius: 17px !important; }
  .h5mt-line.is-cur { background: #2b5c9a !important; border-color: #4ea1ff !important; }
  .h5mt-pl-eps .h5mt-lines { flex: 0 0 auto; }
  .h5mt-ep { min-height: 36px !important; padding: 6px 4px !important; font-size: 13px !important;
    flex: 0 0 auto !important; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .h5mt-ep.is-cur { background: #2b5c9a !important; border-color: #4ea1ff !important; }
  .h5mt-mi { border: 1px solid #34373d; border-radius: 10px; padding: 8px; margin-bottom: 8px; }
  .h5mt-mi .l { font-size: 13px; font-weight: 600; margin-bottom: 2px; word-break: break-all; }
  .h5mt-mi .u { word-break: break-all; color: #8ab4f8; font-size: 12px; margin-bottom: 6px; }
  .h5mt-empty { color: #777; font-size: 12px; padding: 6px 0; }
  .h5mt-toast { position: fixed; left: 50%; bottom: 22%; transform: translateX(-50%);
    background: rgba(0,0,0,.82); color: #fff; padding: 6px 14px; border-radius: 18px;
    font: 13px system-ui, sans-serif; opacity: 0; transition: opacity .18s; pointer-events: none;
    z-index: 2147483647; white-space: nowrap; }

  /* 播放器内控制条（贴视频底边，取代原生控件） */
  .h5mt-skin { position: fixed; display: none; flex-direction: column; justify-content: flex-end;
    background: linear-gradient(rgba(0,0,0,0), rgba(0,0,0,.72)); color: #fff;
    font: 12px system-ui, sans-serif; z-index: 2147483645;
    padding: 26px 4px 4px; box-sizing: border-box; }
  .h5mt-skin-bar { display: flex; align-items: center; gap: 4px; height: 38px; }
  .h5mt-skin button { min-height: 32px !important; height: 32px; padding: 0 6px !important; flex: 0 0 auto !important;
    border-radius: 6px !important; border: none !important; background: rgba(255,255,255,.16) !important;
    color: #fff !important; font-size: 13px !important; line-height: 1 !important; }
  .h5mt-skin-time, .h5mt-skin-dur { font-size: 11px; flex: 0 0 auto; min-width: 32px; text-align: center;
    font-variant-numeric: tabular-nums; white-space: nowrap; }
  .h5mt-skin-seek { flex: 1 1 auto !important; min-width: 40px; min-height: 0 !important; height: 22px; padding: 0 !important;
    border: none !important; background: transparent !important; accent-color: #4ea1ff; }

  .h5mt-pill { position: fixed; right: 12px; bottom: calc(120px + env(safe-area-inset-bottom, 0px));
    width: 44px; height: 44px; border-radius: 50%;
    background: rgba(28,28,30,.86); border: 1px solid rgba(255,255,255,.32); color: #fff;
    font: 15px/42px system-ui, sans-serif; text-align: center; z-index: 2147483647; }
  .h5mt-pill[hidden] { display: none; }
  /* 内置播放器 */
  .h5mt-pl { position: fixed; inset: 0; background: #000; z-index: 2147483646; overflow: hidden; touch-action: none; }
  .h5mt-pl.h5mt-anchored { inset: auto; }
  .h5mt-pl.h5mt-full { left: 0 !important; top: 0 !important; right: auto !important; bottom: auto !important;
    width: 100% !important; height: 100% !important; }
  .h5mt-pl[hidden] { display: none; }
  .h5mt-pl-video { z-index: 1; position: absolute; inset: 0; width: 100%; height: 100%;
    object-fit: contain; background: #000; touch-action: none; }
  .h5mt-pl-top, .h5mt-pl-ctl, .h5mt-pl-center { transition: opacity .18s; }
  .h5mt-pl.h5mt-uihide .h5mt-pl-top,
  .h5mt-pl.h5mt-uihide .h5mt-pl-ctl,
  .h5mt-pl.h5mt-uihide .h5mt-pl-center { opacity: 0; pointer-events: none; }
  .h5mt-pl-top { z-index: 3; position: absolute; left: 0; right: 0; top: 0; display: flex; gap: 10px; align-items: center;
    padding: 10px 16px 18px 20px; background: linear-gradient(rgba(0,0,0,.7), rgba(0,0,0,0)); color: #fff;
    font: 14px system-ui, sans-serif; }
  .h5mt-pl-title { flex: 1 1 auto; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 14px; }
  .h5mt-pl-top button { flex: 0 0 auto !important; min-width: 68px; min-height: 46px !important; height: 46px;
    padding: 0 16px !important; background: rgba(36,36,40,.78) !important; border: 1px solid rgba(255,255,255,.24) !important;
    border-radius: 23px !important; color: #fff !important; font-size: 15px !important; line-height: 1 !important; }
  .h5mt-pl-top button[data-act="pl-close"] { min-width: 46px; font-size: 22px !important; padding: 0 12px !important; }
  .h5mt-pl-top button[data-act="pl-more"] { min-width: 46px; padding: 0 !important; font-size: 20px !important; }
  /* 中央三键 */
  .h5mt-pl-center { z-index: 2; position: absolute; left: 0; right: 0; top: 50%; transform: translateY(-50%);
    display: flex; justify-content: center; align-items: center; gap: 22px; pointer-events: none; }
  .h5mt-pl-center button { pointer-events: auto; flex: 0 0 auto !important; width: 44px; height: 44px;
    min-height: 0 !important; padding: 0 !important; border-radius: 50% !important; border: none !important;
    background: rgba(0,0,0,.45) !important; color: #fff !important; font-size: 12px !important;
    display: flex; align-items: center; justify-content: center; }
  .h5mt-pl-center button.h5mt-cbtn-big { width: 64px; height: 64px; font-size: 24px !important; background: rgba(0,0,0,.5) !important; }
  /* 底部：进度条 + 工具行 */
  .h5mt-pl-ctl { z-index: 3; position: absolute; left: 0; right: 0; bottom: 0; display: flex; flex-direction: column;
    gap: 4px; padding: 26px 10px 10px; background: linear-gradient(rgba(0,0,0,0), rgba(0,0,0,.82)); color: #fff; }
  .h5mt-pl-prog { display: flex; align-items: center; gap: 8px; width: 100%; }
  .h5mt-pl-time, .h5mt-pl-dur { font-size: 12px; flex: 0 0 auto; min-width: 44px; text-align: center;
    font-variant-numeric: tabular-nums; white-space: nowrap; }
  .h5mt-pl-time { text-align: right; }
  .h5mt-pl-dur { text-align: left; }
  .h5mt-pl-bot { display: flex; align-items: center; gap: 8px; width: 100%; }
  .h5mt-pl-bot .h5mt-pl-spacer { flex: 1 1 auto; }
  .h5mt-pl-ctl button { flex: 0 0 auto !important; min-height: 42px !important; height: 42px; padding: 0 12px !important;
    background: rgba(255,255,255,.14) !important; border: none !important; border-radius: 21px !important;
    color: #fff !important; font-size: 14px !important; }
  .h5mt-pl-ctl button[hidden] { display: none !important; }
  .h5mt-pl-ctl button.h5mt-ico { width: 40px !important; min-width: 40px !important; padding: 0 !important;
    display: inline-flex !important; align-items: center !important; justify-content: center !important; }
  .h5mt-pl-ctl button.h5mt-ico svg { display: block; }
  .h5mt-pl-ctl button.h5mt-ico[data-act="pl-quality"] { width: auto !important; min-width: 40px !important;
    padding: 0 7px !important; font-size: 12px !important; letter-spacing: -.02em; }
  .h5mt-pl-seek { flex: 1 1 auto !important; min-width: 30px; min-height: 0 !important; height: 26px; padding: 0 !important;
    border: none !important; background: transparent !important; accent-color: #4ea1ff; }
  .h5mt-pl-eps { z-index: 4; position: fixed; inset: 0; background: rgba(12,12,14,.97);
    overflow: auto; padding: 14px 12px 18px; display: flex; flex-direction: column; gap: 8px; }
  .h5mt-pl-eps[hidden] { display: none; }
  .h5mt-pl-eps-hd { display: flex; justify-content: space-between; align-items: center; color: #fff;
    font: 600 14px system-ui, sans-serif; flex: 0 0 auto; }
  .h5mt-pl-eps-hd button { flex: 0 0 auto !important; min-width: 46px; min-height: 44px !important;
    height: 44px; padding: 0 14px !important; }
  .h5mt-pl-eps-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(76px, 1fr)); gap: 6px; }
  /* 更多面板：底部抽屉 + 遮罩，点空白或 ✕ 退出 */
  .h5mt-more-wrap { z-index: 6; position: fixed; inset: 0; background: rgba(0,0,0,.55);
    display: flex; flex-direction: column; justify-content: flex-end; }
  .h5mt-more-wrap[hidden] { display: none; }
  .h5mt-pl-more { width: 100%; background: rgba(18,18,20,.99);
    border-radius: 16px 16px 0 0; color: #e9e9ea; padding: 6px 14px 24px; display: flex; flex-direction: column;
    gap: 10px; max-height: 82%; overflow: auto; font: 13px system-ui, sans-serif; }
  .h5mt-pl-more-hd { display: flex; align-items: center; justify-content: space-between;
    color: #fff; font: 600 15px system-ui, sans-serif; padding: 2px 0 4px; }
  .h5mt-pl-more-hd button { min-width: 46px !important; min-height: 44px !important; height: 44px;
    padding: 0 14px !important; flex: 0 0 auto !important; }
  .h5mt-mrow { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .h5mt-mrow > span { flex: 0 0 auto; color: #9aa0a6; font-size: 12px; }
  .h5mt-infolist { display: flex; flex-direction: column; gap: 6px; }
  .h5mt-inforow { display: flex; gap: 10px; align-items: flex-start; font-size: 13px; line-height: 1.45;
    background: #202227; border-radius: 8px; padding: 7px 10px; }
  .h5mt-inforow .k { flex: 0 0 78px; color: #9aa0a6; }
  .h5mt-inforow .v { flex: 1 1 auto; color: #e9e9ea; word-break: break-all; }
  .h5mt-inforow .h5mt-infocopy { flex: 0 0 auto !important; min-height: 30px !important; height: 30px;
    padding: 0 10px !important; margin: 0 !important; font-size: 12px !important;
    background: #2b5c9a !important; border: 1px solid #4ea1ff !important; border-radius: 6px !important;
    color: #fff !important; align-self: flex-start; }
  .h5mt-pl-more button { flex: 0 0 auto !important; min-height: 36px !important; height: 36px; padding: 0 12px !important;
    background: #2a2d33 !important; border: 1px solid #3a3d44 !important; border-radius: 8px !important;
    color: #e9e9ea !important; font-size: 13px !important; }
  .h5mt-pl-more button.on { background: #2b5c9a !important; border-color: #4ea1ff !important; }
  /* 音量条：底栏左侧横条（窗口 / 全屏都用同一套） */
  .h5mt-volh { display: flex; align-items: center; gap: 6px; flex: 1 1 auto; min-width: 0; max-width: 150px; }
  .h5mt-volh-ico { flex: 0 0 auto; width: 38px; height: 38px; border-radius: 50%;
    background: rgba(255,255,255,.14); color: #fff; display: flex; align-items: center; justify-content: center; }
  .h5mt-volh-track { position: relative; flex: 1 1 auto; min-width: 40px; height: 30px;
    display: flex; align-items: center; touch-action: none; }
  .h5mt-volh-rail { position: absolute; left: 0; right: 0; top: 50%; height: 4px; margin-top: -2px;
    border-radius: 2px; background: rgba(255,255,255,.35); }
  .h5mt-volh-fill { position: absolute; left: 0; top: 50%; height: 4px; margin-top: -2px;
    width: 100%; border-radius: 2px; background: #fff; }
  .h5mt-volh-knob { position: absolute; top: 50%; width: 16px; height: 16px; margin-top: -8px;
    margin-left: -8px; border-radius: 50%; background: #fff; box-shadow: 0 1px 4px rgba(0,0,0,.6); }
  /* 画面比例 */
  .h5mt-pl.h5mt-ar169 .h5mt-pl-video,
  .h5mt-pl.h5mt-ar43 .h5mt-pl-video { inset: auto; left: 0; right: 0; top: 50%; transform: translateY(-50%);
    width: 100%; height: auto; object-fit: fill; }
  .h5mt-pl.h5mt-ar169 .h5mt-pl-video { aspect-ratio: 16 / 9; }
  .h5mt-pl.h5mt-ar43 .h5mt-pl-video { aspect-ratio: 4 / 3; }
  `;
  var PAGE_CSS = `
  #h5mt-host.h5mt-host-fs { width: 100vw !important; height: 100vh !important; }
  .h5mt-taken { visibility: hidden !important; pointer-events: none !important; }
  html.h5mt-fs, html.h5mt-fs body { overflow: hidden !important; }
  .h5mt-stage { position: fixed !important; top: 0 !important; left: 0 !important;
    width: 100vw !important; height: 100vh !important; height: 100dvh !important;
    max-width: none !important; max-height: none !important; min-width: 0 !important; min-height: 0 !important;
    margin: 0 !important; padding: 0 !important; background: #000 !important;
    z-index: 2147483640 !important; transform: none !important; }
  .h5mt-stage.h5mt-rot { width: 100vh !important; width: 100dvh !important;
    height: 100vw !important; height: 100dvw !important;
    transform-origin: 0 0 !important; transform: translate(100vw, 0) rotate(90deg) !important; }
  .h5mt-stage video { width: 100% !important; height: 100% !important; max-width: 100% !important;
    max-height: 100% !important; object-fit: contain !important; }
  .h5mt-crop .h5mt-stage video { object-fit: cover !important; }
  .h5mt-zt { position: relative !important; z-index: 2147483645 !important; }
  `;

  function ensureHost() {
    if (host) return true;
    var root = D.documentElement;
    if (!root) return false;
    host = D.createElement('div');
    host.id = 'h5mt-host';
    host.style.cssText = 'all:initial;position:fixed;top:0;left:0;width:0;height:0;z-index:2147483647;';
    if (!host.attachShadow) return false;
    sh = host.attachShadow({ mode: 'open' });
    root.appendChild(host);

    var pageStyle = D.createElement('style');
    pageStyle.id = 'h5mt-page-css';
    pageStyle.textContent = PAGE_CSS;
    root.appendChild(pageStyle);

    var st = D.createElement('style');
    st.textContent = CSS;
    sh.appendChild(st);

    ballEl = D.createElement('div');
    ballEl.className = 'h5mt-ball';
    ballEl.textContent = '▦';
    if (!cfg.ball) ballEl.style.display = 'none';
    if (cfg.ballPos.x >= 0) {
      ballEl.style.left = cfg.ballPos.x + 'px';
      ballEl.style.top = cfg.ballPos.y + 'px';
      ballEl.style.right = 'auto';
      ballEl.style.bottom = 'auto';
    }
    sh.appendChild(ballEl);

    skinEl = D.createElement('div');
    skinEl.className = 'h5mt-skin';
    skinEl.innerHTML =
      '<div class="h5mt-skin-bar">' +
        '<button data-act="toggle">▶</button>' +
        '<span class="h5mt-skin-time">0:00</span>' +
        '<input class="h5mt-skin-seek" type="range" min="0" max="1000" value="0">' +
        '<span class="h5mt-skin-dur">0:00</span>' +
        '<button data-act="skin-rate">1.0x</button>' +
        '<button data-act="full">⛶</button>' +
        '<button data-act="more">⋯</button>' +
      '</div>';
    sh.appendChild(skinEl);

    panelEl = D.createElement('div');
    panelEl.className = 'h5mt-panel';
    panelEl.style.display = 'none';
    sh.appendChild(panelEl);

    playerEl = D.createElement('div');
    playerEl.className = 'h5mt-pl';
    playerEl.hidden = true;
    playerEl.innerHTML =
      '<video class="h5mt-pl-video" playsinline webkit-playsinline preload="metadata"></video>' +
      '<div class="h5mt-pl-top">' +
        '<span class="h5mt-pl-title"></span>' +
        '<button data-act="pl-eps">选集</button>' +
        '<button data-act="pl-more">⋮</button>' +
      '</div>' +
      '<div class="h5mt-pl-center">' +
        '<button data-act="pl-back" aria-label="后退10秒">⟲10</button>' +
        '<button data-act="pl-play" class="h5mt-cbtn-big" aria-label="播放/暂停">▶</button>' +
        '<button data-act="pl-fwd" aria-label="前进10秒">⟳10</button>' +
      '</div>' +
      '<div class="h5mt-pl-ctl">' +
        '<div class="h5mt-pl-prog">' +
          '<span class="h5mt-pl-time">0:00</span>' +
          '<input class="h5mt-pl-seek" type="range" min="0" max="1000" value="0">' +
          '<span class="h5mt-pl-dur">0:00</span>' +
        '</div>' +
        '<div class="h5mt-pl-bot">' +
          '<div class="h5mt-volh">' +
            '<div class="h5mt-volh-ico" data-act="pl-mute" aria-label="静音"></div>' +
            '<div class="h5mt-volh-track"><div class="h5mt-volh-rail"></div>' +
              '<div class="h5mt-volh-fill"></div><div class="h5mt-volh-knob"></div></div>' +
          '</div>' +
          '<span class="h5mt-pl-spacer"></span>' +
          '<button data-act="pl-rate">1x</button>' +
          '<button data-act="pl-quality" class="h5mt-ico" hidden aria-label="清晰度" title="清晰度">HD</button>' +
          '<button data-act="pl-pip" class="h5mt-ico" aria-label="画中画" title="画中画">' + ICON_PIP + '</button>' +
          '<button data-act="pl-crop" class="h5mt-ico" aria-label="画面比例" title="画面比例">' + ICON_CROP + '</button>' +
          '<button data-act="pl-full" class="h5mt-ico" aria-label="全屏" title="全屏">' + ICON_FULL + '</button>' +
        '</div>' +
      '</div>' +
      '<div class="h5mt-pl-eps" hidden>' +
        '<div class="h5mt-pl-eps-hd"><span>选集</span><button data-act="pl-eps-close">✕</button></div>' +
        '<div class="h5mt-lines"></div>' +
        '<div class="h5mt-pl-eps-list"></div>' +
      '</div>' +
      '<div class="h5mt-more-wrap" hidden><div class="h5mt-pl-more"></div></div>'
    ;
    sh.appendChild(playerEl);
    plVideo = qs('.h5mt-pl-video', playerEl);
    bindPlayerGestures();
    bindVolSlider();
    plVideo.addEventListener('timeupdate', function () {
      if (!pl.open) return;
      updatePlayerUi();
      if (!plVideo.paused) saveProgress(false);
    });
    plVideo.addEventListener('loadedmetadata', function () { if (pl.open) applyResume(); });
    plVideo.addEventListener('error', function () {
      if (pl.open) toast('播放失败（格式不支持或被跨域拦截）');
    });
    plVideo.addEventListener('pause', function () { if (pl.open) { updatePlayerUi(); saveProgress(true); } });
    plVideo.addEventListener('play', function () { if (pl.open) { updatePlayerUi(); showPlayerUi(); } });
    plVideo.addEventListener('ended', function () {
      if (!pl.open) return;
      clearProgress(activeKey);
      if (pl.eps.length && pl.cur >= 0 && pl.cur + 1 < pl.eps.length) switchEpisode(pl.cur + 1);
    });

    reopenEl = D.createElement('div');
    reopenEl.className = 'h5mt-pill';
    reopenEl.textContent = '▶';
    reopenEl.hidden = true;
    reopenEl.addEventListener('click', function (e) {
      e.stopPropagation();
      e.preventDefault();
      reopenEl.hidden = true;
      take.dismissed = false;
      startTakeover();
    });
    sh.appendChild(reopenEl);

    toastEl = D.createElement('div');
    toastEl.className = 'h5mt-toast';
    sh.appendChild(toastEl);

    bindBall();
    sh.addEventListener('click', onShadowClick);
    sh.addEventListener('input', onShadowInput);
    ['click', 'pointerdown', 'pointerup', 'mousedown', 'touchstart'].forEach(function (evn) {
      sh.addEventListener(evn, function (e) { e.stopPropagation(); }, false);
    });
    applyCrop();
    return true;
  }

  function bindBall() {
    var sx = 0, sy = 0, ox = 0, oy = 0, dragging = false, moved = false;
    ballEl.addEventListener('pointerdown', function (e) {
      e.stopPropagation();
      dragging = true; moved = false;
      var r = ballEl.getBoundingClientRect();
      ox = r.left; oy = r.top; sx = e.clientX; sy = e.clientY;
      try { ballEl.setPointerCapture(e.pointerId); } catch (err) {}
      e.preventDefault();
    });
    ballEl.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      var dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.abs(dx) + Math.abs(dy) > 6) moved = true;
      if (!moved) return;
      var x = Math.max(0, Math.min(innerWidth - 46, ox + dx));
      var y = Math.max(0, Math.min(innerHeight - 46, oy + dy));
      ballEl.style.left = x + 'px';
      ballEl.style.top = y + 'px';
      ballEl.style.right = 'auto';
      ballEl.style.bottom = 'auto';
    });
    ballEl.addEventListener('pointerup', function (e) {
      e.stopPropagation();
      e.preventDefault();
      if (!dragging) return;
      dragging = false;
      if (moved) {
        var r = ballEl.getBoundingClientRect();
        cfg.ballPos = { x: Math.round(r.left), y: Math.round(r.top) };
        saveCfg();
      } else openPanel();
    });
    ballEl.addEventListener('pointercancel', function () { dragging = false; });
  }

  /* ================== 内置播放器手势 ================== */

  var pg = null, pgLong = 0, pgTap = 0, pgTapTimer = 0;

  function togglePlayerUi() {
    if (!playerEl || !pl.open) return;
    if (playerEl.classList.contains('h5mt-uihide')) showPlayerUi();
    else hidePlayerUiNow();
  }

  function bindPlayerGestures() {
    var el = playerEl;
    if (!el) return;
    var isCtl = function (t) {
      return !!(t && t.closest && t.closest('button, input, .h5mt-volh, .h5mt-more-wrap, .h5mt-pl-eps, .h5mt-pl-top, .h5mt-pl-ctl'));
    };
    el.addEventListener('touchstart', function (e) {
      if (!cfg.gesture || !pl.open || !plVideo) return;
      if (isCtl(e.target)) { pg = null; return; }
      if (e.touches.length === 2) {
        pg = { mode: 'pinch', d: touchDist(e.touches), z: plZoom, moved: true, onVideo: false };
        e.preventDefault();
        return;
      }
      if (e.touches.length !== 1) return;
      var t = e.touches[0], pv = plVideo;
      pg = { mode: '', sx: t.clientX, sy: t.clientY, st: pv.currentTime, vol: pv.volume,
             rate: pv.playbackRate || 1, moved: false, seekTo: null, onVideo: e.target === pv };
      clearTimeout(pgLong);
      pgLong = setTimeout(function () {
        if (pg && !pg.mode && !pg.moved) {
          pg.mode = 'speed';
          try { pv.playbackRate = 2; } catch (err) {}
          toast('2x 长按加速');
        }
      }, 400);
      e.preventDefault();
    }, { passive: false });

    el.addEventListener('touchmove', function (e) {
      if (!cfg.gesture || !pl.open || !pg || !plVideo) return;
      if (pg.mode === 'pinch') {
        if (e.touches.length !== 2) return;
        var d = touchDist(e.touches);
        plZoom = Math.max(1, Math.min(4, Math.round(pg.z * d / pg.d * 100) / 100));
        applyPlZoom();
        e.preventDefault();
        return;
      }
      if (e.touches.length !== 1) return;
      var pv = plVideo;
      var t = e.touches[0];
      var dx = t.clientX - pg.sx, dy = t.clientY - pg.sy;
      if (!pg.mode) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        pg.moved = true;
        clearTimeout(pgLong);
        if (Math.abs(dx) >= Math.abs(dy)) pg.mode = 'seek';
        else pg.mode = (pg.sx < (innerWidth || 360) / 2) ? 'bright' : 'vol';
      }
      e.preventDefault();
      if (pg.mode === 'seek') {
        var w = el.clientWidth || innerWidth || 360;
        var dur = isFinite(pv.duration) ? pv.duration : 0;
        var span = Math.max(20, Math.min(300, dur ? dur * 0.5 : 120));
        pg.seekTo = Math.max(0, Math.min(dur || 1e9, pg.st + dx / w * span));
        toast(fmtTime(pg.seekTo) + ' / ' + (dur ? fmtTime(dur) : '--:--'));
      } else if (pg.mode === 'vol') {
        var h = el.clientHeight || innerHeight || 640;
        pv.volume = Math.max(0, Math.min(1, Math.round((pg.vol - dy / (h * 0.7)) * 100) / 100));
        pv.muted = pv.volume === 0;
        syncVolUi();
        toast('音量 ' + Math.round(pv.volume * 100) + '%');
      } else if (pg.mode === 'bright') {
        var h2 = el.clientHeight || innerHeight || 640;
        var b = 1 - dy / (h2 * 0.7);
        b = Math.max(0.25, Math.min(1.8, b));
        pv.style.setProperty('filter', 'brightness(' + (Math.round(b * 100) / 100) + ')', 'important');
      }
    }, { passive: false });

    el.addEventListener('touchend', function (e) {
      if (!pg) return;
      clearTimeout(pgLong);
      var p = pg; pg = null;
      if (!plVideo) return;
      var pv = plVideo;
      if (p.mode === 'pinch') return;
      if (p.mode === 'seek' && p.seekTo != null) {
        try { pv.currentTime = p.seekTo; } catch (err) {}
        return;
      }
      if (p.mode === 'speed') { try { pv.playbackRate = p.rate; } catch (err) {} return; }
      if (p.mode === 'vol') { e.preventDefault(); return; }
      if (p.mode === 'bright') { toast('亮度 ' + Math.round((parseFloat(pv.style.filter.replace(/[^0-9.]/g, '')) || 1) * 100) + '%'); return; }
      if (p.moved || !p.onVideo) return;
      var now = Date.now();
      if (now - pgTap < 320) {
        pgTap = 0;
        clearTimeout(pgTapTimer);
        togglePlay(pv);
        return;
      }
      pgTap = now;
      clearTimeout(pgTapTimer);
      pgTapTimer = setTimeout(togglePlayerUi, 240);
    }, { passive: false });

    el.addEventListener('touchcancel', function () {
      clearTimeout(pgLong);
      if (pg && pg.mode === 'speed' && plVideo) { try { plVideo.playbackRate = pg.rate; } catch (e) {} }
      pg = null;
    }, { passive: true });
  }

  function openPanel() {
    if (!ensureHost()) return;
    panelEl.style.display = 'flex';
    renderPanel();
  }
  function closePanel() {
    if (panelEl) panelEl.style.display = 'none';
    if (video && !video.paused) scheduleSkinHide();
  }
  function refreshDynamic() {
    if (panelEl && panelEl.style.display !== 'none') renderPanel();
  }

  function renderMediaHtml() {
    var h = '';
    if (!mediaList.length) h += '<div class="h5mt-empty">暂未捕获到媒体地址（可先播放一段再打开）</div>';
    var max = Math.min(mediaList.length, 40);
    for (var i = 0; i < max; i++) {
      var it = mediaList[i];
      h += '<div class="h5mt-mi">';
      h += '<div class="l">' + esc(it.label) + '</div>';
      h += '<div class="u">' + esc(it.url) + '</div>';
      h += '<div class="h5mt-row" style="margin:0">';
      h += '<button data-act="copy" data-i="' + i + '">复制</button>';
      h += '<button data-act="openm" data-i="' + i + '">打开</button>';
      h += '<button data-act="playm" data-i="' + i + '">内置播放</button>';
      h += '<button data-act="dl" data-i="' + i + '">下载</button>';
      h += '</div></div>';
    }
    if (mediaList.length > max) h += '<div class="h5mt-empty">…还有 ' + (mediaList.length - max) + ' 条未显示</div>';
    return h;
  }

  function renderCfgHtml() {
    var h = '';
    h += '<div class="h5mt-hint">当前站点：' + esc(HOST) + '（' + (isAllowed(HOST) ? '已启用' : '未启用') + '）</div>';
    h += '<div class="h5mt-row"><button data-act="toggleSite">' + (isAllowed(HOST) ? '排除当前站点' : '启用当前站点') + '</button></div>';
    h += '<div class="h5mt-hint">启用列表（自定义）</div><div class="h5mt-chips">';
    if (!cfg.allow.length) h += '<span class="h5mt-empty">无</span>';
    cfg.allow.forEach(function (d) {
      h += '<span class="h5mt-chip">' + esc(d) + '<button data-act="delAllow" data-d="' + esc(d) + '">✕</button></span>';
    });
    h += '</div>';
    h += '<div class="h5mt-hint">排除列表</div><div class="h5mt-chips">';
    if (!cfg.deny.length) h += '<span class="h5mt-empty">无</span>';
    cfg.deny.forEach(function (d) {
      h += '<span class="h5mt-chip">' + esc(d) + '<button data-act="delDeny" data-d="' + esc(d) + '">✕</button></span>';
    });
    h += '</div>';
    h += '<div class="h5mt-row"><input id="h5mt-dom" placeholder="example.com" autocapitalize="off" autocomplete="off" spellcheck="false">';
    h += '<button data-act="addAllow">加入启用</button><button data-act="addDeny">加入排除</button></div>';
    h += '<div class="h5mt-row"><button data-act="tgTake">接管站点播放器：' + (cfg.takeover ? '开' : '关') + '</button>';
    h += '<button data-act="tgAuto">直链自动播放：' + (cfg.autoPlay ? '开' : '关') + '</button>';
    h += '<button data-act="tgGesture">触摸手势：' + (cfg.gesture ? '开' : '关') + '</button>';
    h += '<button data-act="tgBall">悬浮球：' + (cfg.ball ? '开' : '关') + '</button>';
    h += '<button data-act="tgSkin">控制条：' + (cfg.skin ? '开' : '关') + '</button></div>';
    return h;
  }

  function renderPanel() {
    if (!panelEl) return;
    var h = '<div class="h5mt-sheet">';
    h += '<div class="h5mt-hd"><span>H5 视频工具箱</span><button data-act="close">✕</button></div>';
    h += '<div class="h5mt-row">' +
      '<button data-act="openpl">▶ 内置播放器</button>' +
      '<button data-act="toggle">▶ / ⏸</button>' +
      '<button data-act="rw">◀ 5s</button>' +
      '<button data-act="ff">5s ▶</button>' +
      '</div>';
    h += '<div class="h5mt-row">' +
      '<button data-act="full">⛶ 全屏</button>' +
      '<button data-act="webfull">▣ 网页全屏</button>' +
      '<button data-act="pip">⧉ 画中画</button>' +
      '<button data-act="shot">📷 截图</button>' +
      '<button data-act="next">⏭ 下一集</button>' +
      '</div>';
    h += '<div class="h5mt-row">' +
      '<button data-act="r-">－ 倍速</button>' +
      '<span class="h5mt-val" style="flex:1 1 20%">' + (Number(cfg.rate) || 1).toFixed(2) + 'x</span>' +
      '<button data-act="r+">＋ 倍速</button>' +
      '</div>';
    h += '<div class="h5mt-row">' +
      '<button data-act="z-">缩小</button>' +
      '<button data-act="z+">放大</button>' +
      '<button data-act="z0">重置缩放</button>' +
      '<button data-act="crop">裁剪填充：' + (cfg.crop ? '开' : '关') + '</button>' +
      '</div>';
    h += '<div class="h5mt-row">' +
      '<button data-act="eps">' + (showEps ? '▾' : '▸') + ' 选集 (' + pl.eps.length + ')</button>' +
      '<button data-act="media">' + (showMedia ? '▾' : '▸') + ' 媒体地址 (' + mediaList.length + ')</button>' +
      '<button data-act="cfg">' + (showCfg ? '▾' : '▸') + ' 站点设置</button>' +
      '</div>';
    if (showEps) h += '<div class="h5mt-sub"><div class="h5mt-lines">' + linesHtml() + '</div><div class="h5mt-eps-panel">' + epsListHtml() + '</div></div>';
    if (showMedia) h += '<div class="h5mt-sub">' + renderMediaHtml() + '</div>';
    if (showCfg) h += '<div class="h5mt-sub">' + renderCfgHtml() + '</div>';
    h += '</div>';
    panelEl.innerHTML = h;
  }

  function onShadowClick(e) {
    if (e.target === panelEl) { closePanel(); return; }
    if (e.target && e.target.classList && e.target.classList.contains('h5mt-more-wrap')) { closeMore(); return; }
    if (e.target && e.target.closest && e.target.closest('.h5mt-more-wrap') && !e.target.closest('[data-act]')) { closeMore(); return; }
    if (e.target && e.target.classList && e.target.classList.contains('h5mt-pl-eps')) {
      var epsP = qs('.h5mt-pl-eps', playerEl);
      if (epsP) epsP.hidden = true;
      return;
    }
    if (e.target && e.target.closest && e.target.closest('.h5mt-pl-eps') && !e.target.closest('[data-act]')) {
      var epsP2 = qs('.h5mt-pl-eps', playerEl);
      if (epsP2) epsP2.hidden = true;
      return;
    }
    if (pl.open && e.target === plVideo) {
      if (playerEl.classList.contains('h5mt-uihide')) showPlayerUi();
      else hidePlayerUiNow();
      return;
    }
    var t = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
    if (!t) return;
    var act = t.getAttribute('data-act');
    if (!act) return;
    if (e.target !== plVideo) e.preventDefault();
    if (pl.open) showPlayerUi();
    else if (skinVisible) scheduleSkinHide();
    doAct(act, t);
  }

  function onShadowInput(e) {
    var t = e.target;
    if (!t) return;
    if (t.classList && t.classList.contains('h5mt-pl-seek')) {
      seekLock = Date.now() + 1200;
      if (plVideo && isFinite(plVideo.duration)) plVideo.currentTime = plVideo.duration * (+t.value / 1000);
    } else if (t.classList && t.classList.contains('h5mt-skin-seek')) {
      skinSeekLock = Date.now() + 1200;
      if (video && isFinite(video.duration)) video.currentTime = video.duration * (+t.value / 1000);
    }
  }

  var RATE_CYCLE = [1, 1.25, 1.5, 2, 2.5, 3, 0.75];
  function cycleRate() {
    var cur = cfg.rate || 1;
    for (var i = 0; i < RATE_CYCLE.length; i++) {
      if (RATE_CYCLE[i] > cur + 0.001) return setRate(RATE_CYCLE[i]);
    }
    setRate(RATE_CYCLE[0]);
  }

  function doAct(act, el) {
    switch (act) {
      case 'close': closePanel(); break;
      case 'toggle': togglePlay(); break;
      case 'rw': seekBy(-5); break;
      case 'ff': seekBy(5); break;
      case 'full': toggleNativeFS(); break;
      case 'webfull': toggleWebFS(); break;
      case 'pip': togglePip(); break;
      case 'shot': shot(); break;
      case 'next': nextVideo(); break;
      case 'r-': setRate((cfg.rate || 1) - 0.1); break;
      case 'r+': setRate((cfg.rate || 1) + 0.1); break;
      case 'z-': zoomBy(-0.2); break;
      case 'z+': zoomBy(0.2); break;
      case 'z0': resetZoom(); toast('已重置缩放'); refreshDynamic(); break;
      case 'crop': cfg.crop = !cfg.crop; saveCfg(); applyCrop(); refreshDynamic(); break;
      case 'openpl': closePanel(); openBestPlayer(); break;
      case 'eps':
        showEps = !showEps;
        if (showEps && !pl.eps.length) reloadPlaylist();
        renderPanel();
        break;
      case 'ep': switchEpisode(+el.getAttribute('data-i')); if (panelEl && panelEl.style.display !== 'none' && pl.open) closePanel(); break;
      case 'line': {
        var sid = el.getAttribute('data-sid');
        var curNid = (pl.cur >= 0 && pl.eps[pl.cur]) ? (pl.eps[pl.cur].nid || (pl.cur + 1)) : 0;
        var wasOpen = pl.open;
        applyLine(sid);
        if (wasOpen && curNid) {
          var idx = -1;
          for (var li = 0; li < pl.eps.length; li++) {
            if ((pl.eps[li].nid || (li + 1)) === curNid) { idx = li; break; }
          }
          if (idx < 0) idx = Math.min(curNid - 1, pl.eps.length - 1);
          if (idx >= 0) switchEpisode(idx);
        } else refreshEpsUi();
        break;
      }
      case 'media':
        showMedia = !showMedia;
        if (showMedia) { collectResourceEntries(); collectSiteMedia(); }
        renderPanel();
        break;
      case 'cfg': showCfg = !showCfg; renderPanel(); break;
      case 'toggleSite': toggleCurrentSite(); break;
      case 'addAllow':
      case 'addDeny': {
        var inp = sh.querySelector('#h5mt-dom');
        var dv = normDomain(inp ? inp.value : '');
        if (!dv || dv.indexOf('.') < 0) { toast('请输入域名，如 example.com'); break; }
        if (act === 'addAllow') {
          cfg.deny = cfg.deny.filter(function (d) { return d !== dv; });
          if (cfg.allow.indexOf(dv) < 0) cfg.allow.push(dv);
        } else {
          cfg.allow = cfg.allow.filter(function (d) { return d !== dv; });
          if (cfg.deny.indexOf(dv) < 0) cfg.deny.push(dv);
        }
        saveCfg();
        renderPanel();
        toast('已保存');
        break;
      }
      case 'delAllow':
      case 'delDeny': {
        var dd = el.getAttribute('data-d');
        cfg.allow = cfg.allow.filter(function (x) { return x !== dd; });
        cfg.deny = cfg.deny.filter(function (x) { return x !== dd; });
        saveCfg();
        renderPanel();
        break;
      }
      case 'tgGesture': cfg.gesture = !cfg.gesture; saveCfg(); renderPanel(); break;
      case 'tgTake':
        cfg.takeover = !cfg.takeover; saveCfg(); renderPanel();
        if (cfg.takeover) { take.dismissed = false; tryAutoTakeover(); }
        else if (take.active) closePlayer();
        break;
      case 'tgAuto':
        cfg.autoPlay = !cfg.autoPlay; saveCfg(); renderPanel();
        if (cfg.autoPlay) tryAutoDirect();
        break;
      case 'tgBall':
        cfg.ball = !cfg.ball; saveCfg();
        if (ballEl) ballEl.style.display = cfg.ball ? '' : 'none';
        renderPanel();
        break;
      case 'tgSkin':
        cfg.skin = !cfg.skin; saveCfg();
        if (!cfg.skin && skinEl) skinEl.style.display = 'none';
        renderPanel();
        break;
      case 'copy': {
        var it = mediaList[+el.getAttribute('data-i')];
        if (it) { try { GM_setClipboard(it.url, 'text'); } catch (e) {} toast('已复制'); }
        break;
      }
      case 'openm': {
        var it2 = mediaList[+el.getAttribute('data-i')];
        if (it2) {
          var a = D.createElement('a');
          a.href = it2.url; a.target = '_blank'; a.rel = 'noopener'; a.style.display = 'none';
          D.body.appendChild(a); a.click(); a.remove();
        }
        break;
      }
      case 'playm': {
        var it3 = mediaList[+el.getAttribute('data-i')];
        if (it3) { closePanel(); setEpisodes([]); openPlayer(it3.url, it3.label); }
        break;
      }
      case 'dl': downloadMedia(mediaList[+el.getAttribute('data-i')]); break;

      /* 内置播放器 */
      case 'pl-play': if (plVideo) togglePlay(plVideo); break;
      case 'pl-back': seekBy(-10, plVideo); break;
      case 'pl-fwd': seekBy(10, plVideo); break;
      case 'pl-rate': cycleRate(); break;
      case 'pl-full': togglePlayerFullscreen(); break;
      case 'pl-close':
      case 'pl-exit': closePlayer(); break;
      case 'pl-more': if (moreOpen()) closeMore(); else openMore(); break;
      case 'pl-more-close': closeMore(); break;
      case 'pl-crop': if (moreOpen()) closeMore(); else openAspect(); break;
      case 'pl-quality': openQualitySheet(); break;
      case 'hls-q': {
        var qi = +el.getAttribute('data-i');
        try { if (pl.hls) pl.hls.currentLevel = qi; } catch (e) {}
        closeMore();
        toast('清晰度已切换');
        break;
      }
      case 'site-q': {
        var se = siteQOpts[+el.getAttribute('data-i')];
        if (se) { try { se.click(); } catch (e) {} toast('清晰度：' + (se.textContent || '').trim()); }
        closeMore();
        break;
      }
      case 'pl-ar': setAspect(el.getAttribute('data-ar')); break;
      case 'pl-mute':
        if (plVideo) { plVideo.muted = !plVideo.muted; updatePlayerUi(); }
        break;
      case 'pl-pip': togglePip(plVideo); break;
      case 'pl-info': openInfoSheet(); break;
      case 'pl-more-back': openMore(); break;
      case 'pl-copyaddr': {
        var ca = mediaAddrOf().url;
        try { GM_setClipboard(ca, 'text'); } catch (e) {}
        toast('已复制播放地址');
        break;
      }
      case 'pl-copyblob': {
        var cb = blobAddrOf();
        if (!cb) return toast('没有 blob 流地址');
        try { GM_setClipboard(cb, 'text'); } catch (e) {}
        toast('已复制 blob 流地址');
        break;
      }
      case 'pl-copyinfo':
        try { GM_setClipboard(infoText(), 'text'); } catch (e) {}
        toast('已复制全部信息');
        break;
      case 'pl-eps': {
        var box = qs('.h5mt-pl-eps', playerEl);
        if (box) {
          if (box.hidden && !pl.eps.length) reloadPlaylist();
          box.hidden = !box.hidden;
          if (!box.hidden) refreshEpsUi();
        }
        break;
      }
      case 'pl-eps-close': {
        var box2 = qs('.h5mt-pl-eps', playerEl);
        if (box2) box2.hidden = true;
        break;
      }
      case 'skin-rate': cycleRate(); break;
      case 'more': openPanel(); break;
    }
  }

  /* ================== 菜单 ================== */

  try {
    GM_registerMenuCommand('⚙ 打开 H5 视频工具箱', openPanel);
    GM_registerMenuCommand('▶ 用内置播放器播放', openBestPlayer);
    GM_registerMenuCommand('开启/关闭直链自动播放', function () {
      cfg.autoPlay = !cfg.autoPlay; saveCfg();
      toast('直链自动播放：' + (cfg.autoPlay ? '开' : '关'));
      if (cfg.autoPlay) tryAutoDirect();
    });
    GM_registerMenuCommand('启用/排除当前站点', toggleCurrentSite);
    GM_registerMenuCommand('显示/隐藏悬浮球', function () {
      cfg.ball = !cfg.ball; saveCfg();
      if (ballEl) ballEl.style.display = cfg.ball ? '' : 'none';
      toast('悬浮球：' + (cfg.ball ? '开' : '关'));
    });
    GM_registerMenuCommand('开启/关闭视频控制条', function () {
      cfg.skin = !cfg.skin; saveCfg();
      toast('控制条：' + (cfg.skin ? '开' : '关'));
    });
    GM_registerMenuCommand('开启/关闭触摸手势', function () {
      cfg.gesture = !cfg.gesture; saveCfg();
      toast('触摸手势：' + (cfg.gesture ? '开' : '关'));
    });
  } catch (e) {}

  /* ================== 轮询 ================== */

  var skinVisible = false, skinHideTimer = 0;

  function showSkin(autoHide) {
    if (!cfg.skin || !skinEl) return;
    skinVisible = true;
    if (skinEl.style.display !== 'block') skinEl.style.display = 'block';
    clearTimeout(skinHideTimer);
    if (autoHide !== false) {
      skinHideTimer = setTimeout(function () {
        if (video && !video.paused) hideSkin();
      }, 3200);
    }
  }
  function hideSkin() {
    skinVisible = false;
    clearTimeout(skinHideTimer);
    if (skinEl && skinEl.style.display !== 'none') skinEl.style.display = 'none';
  }
  function scheduleSkinHide() {
    clearTimeout(skinHideTimer);
    if (!skinVisible) return;
    skinHideTimer = setTimeout(function () { if (video && !video.paused) hideSkin(); }, 3200);
  }
  function toggleSkinByTap() {
    if (!cfg.skin || pl.open || !video) return;
    if (skinVisible) hideSkin(); else showSkin(true);
  }

  function tickFast() {
    try {
      if (pl.open) {
        if (adopt) {
          if (!adopt.el || !adopt.el.isConnected) {
            // 站点换集后把 video 重建了：退出当前接管并允许下一次 tick 自动重新接管新 video
            closePlayer();
            take.dismissed = false;
            if (reopenEl) reopenEl.hidden = true;
            return;
          }
          if (plVideo && !plVideo.paused) saveProgress(false);
        }
        updatePlayerUi(); anchorPlayer(); return;
      }
      if (!video || !cfg.skin || !skinEl || !host) { hideSkin(); return; }
      var r = topRect(video);
      if (!r || r.width < 160 || r.height < 90 || r.bottom < 24 || r.top > innerHeight - 24) {
        if (skinVisible) hideSkin();
        return;
      }
      if (!skinVisible) return;
      showSkinAt(r);
      updateSkinUi();
    } catch (e) {}
  }
  function showSkinAt(r) {
    var off = nativeBarOffset(); // B站 / YouTube 保留原生控件，我们的条贴在它们上方
    var h = 68;
    var left = Math.max(0, Math.round(r.left));
    var width = Math.max(160, Math.round(r.width));
    var bottom = Math.min(innerHeight, Math.round(r.bottom)) - off;
    if (webFS && rotated) { left = 0; width = Math.max(160, innerWidth); bottom = innerHeight; }
    var top = Math.round(bottom - h);
    if (top < 0) top = 0;
    skinEl.style.left = left + 'px';
    skinEl.style.top = top + 'px';
    skinEl.style.width = width + 'px';
    skinEl.style.height = h + 'px';
  }
  function updateSkinUi() {
    if (!video || !skinEl) return;
    var d = video.duration, t = video.currentTime;
    var tEl = qs('.h5mt-skin-time', skinEl);
    if (tEl) tEl.textContent = fmtTime(t);
    var dEl = qs('.h5mt-skin-dur', skinEl);
    if (dEl) dEl.textContent = isFinite(d) ? fmtTime(d) : '--:--';
    var seek = qs('.h5mt-skin-seek', skinEl);
    if (seek && Date.now() > skinSeekLock) {
      seek.value = isFinite(d) && d > 0 ? Math.round(t / d * 1000) : 0;
    }
    var pb = qs('[data-act="toggle"]', skinEl);
    if (pb) pb.textContent = video.paused ? '▶' : '⏸';
    var rb = qs('[data-act="skin-rate"]', skinEl);
    if (rb) rb.textContent = (numberOr1(cfg.rate)).toFixed(2) + 'x';
  }
  function numberOr1(n) { return typeof n === 'number' && isFinite(n) && n > 0 ? n : 1; }

  function tick() {
    if (D.hidden) return;
    ensureHost();
    if (pl.open) return;
    pickVideo();
    if (video && replaceNativeOn() && cfg.skin) {
      try { if (video.controls) video.controls = false; } catch (e) {}
    }
    tryAutoTakeover();
    tryAutoDirect();
  }

  /* 自适应轮询：有 video / 接管中跑原来的 900 + 300ms，空闲时降频到 2.2s + 2s */
  var tickDelay = 900, fastDelay = 300;
  function loopTick() {
    try { tick(); } catch (e) {}
    tickDelay = (video || adopt || pl.open) ? 900 : 2200;
    setTimeout(loopTick, tickDelay);
  }
  function loopFast() {
    try { tickFast(); } catch (e) {}
    fastDelay = (video || adopt || pl.open) ? 300 : 2000;
    setTimeout(loopFast, fastDelay);
  }
  setTimeout(loopTick, 900);
  setTimeout(loopFast, 300);

  // 自动激活后的提示（等 ensureHost 造好 toast 再弹）
  if (AUTO_START) {
    setTimeout(function () { try { toast('已自动启用 · 菜单/悬浮球可用'); } catch (e) {} }, 1200);
  }
  } // boot

  /* ================== 启动 ================== */

  function hasPlayerOnPage() {
    try {
      var vs = D.getElementsByTagName('video');
      for (var i = 0; i < vs.length; i++) {
        var r = vs[i].getBoundingClientRect();
        if (r.width >= 120 && r.height >= 60) return true;
      }
      if (D.querySelector('.dplayer, .art-video-player, .video-js, .xgplayer, .jwplayer, .plyr, .html5-video-player, .shaka-video-container, #bilibili-player, #mytvsuper-player, .mac-player')) return true;
      var ifs = D.querySelectorAll('iframe');
      for (var k = 0; k < ifs.length; k++) {
        var f = ifs[k];
        if (f.getAttribute('credentialless') !== null) continue;
        var r2 = f.getBoundingClientRect();
        if (r2.width < 200 || r2.height < 110) continue;
        var hint = ((f.id || '') + ' ' + (f.className || '') + ' ' + (f.src || '')).toLowerCase();
        if (/player|video|hls|dash|mytv|tvb|viu/.test(hint)) return true;
      }
    } catch (e) {}
    return false;
  }

  var detectTimer = 0, detectTries = 0;
  function attemptBoot() {
    if (BOOTED) return;
    if (D.hidden) { detectTimer = setTimeout(attemptBoot, 2500); return; }
    detectTries++;
    if (hasPlayerOnPage()) { boot(); return; }
    if (detectTries > 30) return;   // 兜底轮询封顶，之后交给事件触发
    detectTimer = setTimeout(attemptBoot, detectTries <= 8 ? 1200 : 3000);
  }

  // 未启用站点：播放器开始播 / 元数据就绪 / 页面 load 时才去检测，平时不轮询
  function hintPlayer() {
    if (BOOTED) return;
    clearTimeout(detectTimer);
    detectTimer = setTimeout(function () {
      if (BOOTED) return;
      detectTries = 0;
      if (hasPlayerOnPage()) { boot(); return; }
      attemptBoot();
    }, 180);
  }
  if (AUTO_START) {
    try { D.addEventListener('play', hintPlayer, true); } catch (e) {}
    try { D.addEventListener('loadedmetadata', hintPlayer, true); } catch (e) {}
    try { window.addEventListener('load', hintPlayer, { once: true, capture: true }); } catch (e) {}
  }

  if (!AUTO_START) boot();
  else attemptBoot();

})();
