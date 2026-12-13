/**
 * Giscus 评论加载器（ShokaX 适配版）
 *
 * 设计要点：
 * 1. 只在存在 #comments 的页面（文章页）初始化，首页/归档页不加载；
 * 2. 评论区滚入视口才创建 iframe，避免每篇文章都在首屏拉一个跨域子页面；
 * 3. 主题色同时参考 ShokaX 的 data-theme、localStorage.theme 和系统偏好，
 *    避免出现白底 iframe 挂在暗色页面上的闪烁；
 * 4. 挂载超时会给出可点击的兜底链接，不会永远停在"评论加载中"。
 */
(function () {
  'use strict';

  var GISCUS_ORIGIN = 'https://giscus.app';

  function readTheme() {
    var attr = document.documentElement.getAttribute('data-theme');
    if (attr === 'dark') return 'dark';
    if (attr === 'light') return 'light';
    try {
      var stored = localStorage.getItem('theme');
      if (stored === 'dark' || stored === 'light') return stored;
    } catch (e) {
      /* localStorage 在隐私模式下可能抛错，忽略即可 */
    }
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
    return 'light';
  }

  function sendTheme(iframe) {
    if (!iframe || !iframe.contentWindow) return;
    iframe.contentWindow.postMessage(
      { giscus: { setConfig: { theme: readTheme() } } },
      GISCUS_ORIGIN
    );
  }

  function createFallback(container, cfg) {
    var link = document.createElement('a');
    link.href = GISCUS_ORIGIN + '/' + (cfg.lang || 'zh-CN');
    link.target = '_blank';
    link.rel = 'noopener';
    link.textContent = '在 giscus.app 上查看评论';
    var tip = document.createElement('div');
    tip.className = 'giscus-error';
    tip.textContent = '评论组件加载超时，可能是网络无法访问 giscus.app。';
    container.innerHTML = '';
    container.appendChild(tip);
    container.appendChild(link);
  }

  function mountGiscus(mount, cfg) {
    if (mount.dataset.giscusInit === 'true') return;
    mount.dataset.giscusInit = 'true';

    var container = document.createElement('div');
    container.className = 'giscus';
    mount.appendChild(container);

    var loading = document.createElement('div');
    loading.className = 'giscus-loading';
    loading.textContent = '评论加载中…';
    container.appendChild(loading);

    var script = document.createElement('script');
    script.src = GISCUS_ORIGIN + '/client.js';
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.setAttribute('data-repo', cfg.repo);
    script.setAttribute('data-repo-id', cfg.repoId);
    script.setAttribute('data-category', cfg.category || '');
    script.setAttribute('data-category-id', cfg.categoryId);
    script.setAttribute('data-mapping', cfg.mapping || 'pathname');
    script.setAttribute('data-strict', cfg.strict === false ? '0' : '1');
    script.setAttribute('data-reactions-enabled', cfg.reactionsEnabled === false ? '0' : '1');
    script.setAttribute('data-emit-metadata', '0');
    script.setAttribute('data-input-position', cfg.inputPosition || 'bottom');
    script.setAttribute('data-theme', readTheme());
    script.setAttribute('data-lang', cfg.lang || 'zh-CN');
    // 懒加载由本脚本的 IntersectionObserver 负责，这里不再叠加 giscus 的 lazy
    script.setAttribute('data-loading', 'eager');
    document.body.appendChild(script);

    var iframe = null;
    var ready = false;
    var timeout = setTimeout(function () {
      if (!ready) createFallback(container, cfg);
    }, cfg.loadTimeout > 0 ? cfg.loadTimeout : 15000);

    function bindIframe() {
      var next = container.querySelector('iframe.giscus-frame');
      if (!next || next === iframe) return;
      iframe = next;
      iframe.classList.remove('giscus-frame--loading');
      iframe.addEventListener('load', function () {
        ready = true;
        clearTimeout(timeout);
        var el = container.querySelector('.giscus-loading');
        if (el) el.remove();
        sendTheme(iframe);
      });
    }

    // giscus 的 client.js 异步创建 iframe，监听它出现
    new MutationObserver(bindIframe).observe(container, { childList: true, subtree: true });
    bindIframe();

    // 跟随 ShokaX 的亮/暗色切换
    new MutationObserver(function () {
      if (ready) sendTheme(iframe);
    }).observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme']
    });
  }

  function start() {
    var cfg = window.__GISCUS_CONFIG__;
    if (!cfg || !cfg.enable) return;

    var mount = document.getElementById('comments');
    // 没有 #comments 的页面（首页、归档、标签页）不加载评论
    if (!mount || mount.dataset.giscusLazy === 'true') return;
    mount.dataset.giscusLazy = 'true';

    if (!cfg.repo || !cfg.repoId || !cfg.categoryId) {
      console.warn('[giscus] 配置不完整，请检查 _config.shokax.yml 中的 giscus 配置。');
      return;
    }

    var lazy = cfg.lazyLoading !== false;
    if (!lazy || typeof IntersectionObserver === 'undefined') {
      mountGiscus(mount, cfg);
      return;
    }

    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        mountGiscus(mount, cfg);
      });
    }, { rootMargin: '200px 0px', threshold: 0.01 });
    observer.observe(mount);
  }

  // 必须等 DOMContentLoaded 之后再读主题：ShokaX 的 autoDarkmode 也挂在同一个
  // 事件上，早于它执行会读到空的 data-theme，导致暗色页面闪一个白色 iframe。
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
