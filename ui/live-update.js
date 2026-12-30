/* 惠城产业风洞 · 实时更新入口（自包含，无外部依赖）
   功能：
   1) 所有页面右下角提供「实时更新」按钮；输入密码后调用本机实时更新服务；
   2) 读取 data/site-manifest.json，在页面角落提示最新官方快报；
   3) 页面打开期间轮询 manifest，发现影响本页的版本变化后自动刷新；
   4) 公网静态站点没有更新服务时给出明确指引，不报错、不破坏页面。
*/
(function () {
  'use strict';
  if (window.__hcLiveUpdateMounted) return;
  window.__hcLiveUpdateMounted = true;

  var file = (location.pathname.split('/').pop() || 'index.html');
  var BASE_VERSION = null;
  var manifestCache = null;

  var CSS = '' +
  '#hc-live-btn{position:fixed;right:max(12px,env(safe-area-inset-right));bottom:max(66px,calc(env(safe-area-inset-bottom) + 58px));z-index:2147482100;display:inline-flex;align-items:center;gap:7px;height:38px;padding:0 13px 0 9px;border-radius:999px;border:1px solid rgba(227,189,127,.38);background:rgba(8,14,26,.9);color:#f4f1ea;font:700 12.5px/1 -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;cursor:pointer;box-shadow:0 10px 30px -12px rgba(0,0,0,.7);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px)}' +
  '#hc-live-btn .dot{width:9px;height:9px;border-radius:50%;background:#4ade80;box-shadow:0 0 0 3px rgba(74,222,128,.18)}' +
  '#hc-live-btn.busy .dot{background:#e3bd7f;animation:hcLivePulse 1s infinite}' +
  '@keyframes hcLivePulse{0%,100%{opacity:1}50%{opacity:.25}}' +
  '#hc-live-banner{position:fixed;top:12px;right:12px;z-index:2147482200;max-width:min(440px,calc(100vw - 24px));padding:11px 34px 11px 13px;border-radius:12px;border:1px solid rgba(227,189,127,.36);background:rgba(8,14,26,.94);color:#e8edf3;font:500 12px/1.55 -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;box-shadow:0 16px 40px -18px rgba(0,0,0,.9);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);display:none}' +
  '#hc-live-banner.show{display:block}' +
  '#hc-live-banner b{color:#e3bd7f;font-weight:800}' +
  '#hc-live-banner .x{position:absolute;top:6px;right:7px;width:22px;height:22px;border:0;border-radius:50%;background:rgba(255,255,255,.08);color:#cbd5e1;cursor:pointer;line-height:22px;font-size:13px;padding:0}' +
  '#hc-live-banner a{color:#9bd0ff;text-decoration:none}' +
  '#hc-live-modal{position:fixed;inset:0;z-index:2147482300;display:none;align-items:center;justify-content:center;background:rgba(2,5,10,.62);-webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px);padding:16px}' +
  '#hc-live-modal.show{display:flex}' +
  '#hc-live-card{width:min(420px,100%);border-radius:16px;border:1px solid rgba(227,189,127,.28);background:linear-gradient(165deg,#111c30,#070d19);color:#e8edf3;padding:18px 18px 16px;box-shadow:0 30px 80px -24px #000;font:500 13px/1.65 -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif}' +
  '#hc-live-card h3{margin:0 0 4px;font-size:16px;color:#f4f1ea}' +
  '#hc-live-card .sub{font-size:11.5px;color:#93a2b0;margin-bottom:12px}' +
  '#hc-live-card input{width:100%;box-sizing:border-box;height:40px;border-radius:10px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.05);color:#f4f1ea;padding:0 12px;font:600 14px/1 inherit;outline:none}' +
  '#hc-live-card input:focus{border-color:rgba(227,189,127,.65)}' +
  '#hc-live-actions{display:flex;gap:8px;margin-top:12px}' +
  '#hc-live-actions button{flex:1;height:38px;border-radius:10px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.05);color:#dbe5f0;font:700 13px/1 inherit;cursor:pointer}' +
  '#hc-live-actions button.primary{background:linear-gradient(135deg,#f0d5a2,#d8a85a);border-color:#e3bd7f;color:#101827}' +
  '#hc-live-actions button:disabled{opacity:.5;cursor:default}' +
  '#hc-live-msg{margin-top:10px;font-size:12px;color:#93a2b0;min-height:20px;white-space:pre-wrap;word-break:break-word}' +
  '#hc-live-msg.ok{color:#4ade80}#hc-live-msg.err{color:#fb7185}#hc-live-msg.warn{color:#e3bd7f}' +
  '@media(max-width:600px){#hc-live-btn{height:34px;font-size:11.5px;padding:0 10px 0 8px;bottom:62px}#hc-live-banner{top:8px;right:8px;font-size:11px}}';

  function injectStyle() {
    if (document.getElementById('hc-live-style')) return;
    var st = document.createElement('style');
    st.id = 'hc-live-style';
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function mountBtn() {
    if (document.getElementById('hc-live-btn')) return;
    var btn = document.createElement('button');
    btn.id = 'hc-live-btn';
    btn.type = 'button';
    btn.title = '实时更新：输入密码后检查官方公开数据是否有变化';
    btn.innerHTML = '<span class="dot" aria-hidden="true"></span><span>实时更新</span>';
    btn.addEventListener('click', openModal);
    document.body.appendChild(btn);

    var banner = document.createElement('div');
    banner.id = 'hc-live-banner';
    banner.setAttribute('role', 'status');
    document.body.appendChild(banner);

    var modal = document.createElement('div');
    modal.id = 'hc-live-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.innerHTML = '<div id="hc-live-card">' +
      '<h3>实时更新</h3>' +
      '<div class="sub">输入更新密码，检查惠城区官方公开数据；有变化才写入并刷新涉及页面，无变化不改任何文件。</div>' +
      '<input id="hc-live-pwd" type="password" autocomplete="off" placeholder="更新密码" aria-label="更新密码">' +
      '<div id="hc-live-actions"><button type="button" id="hc-live-cancel">取消</button><button type="button" class="primary" id="hc-live-go">开始检查</button></div>' +
      '<div id="hc-live-msg"></div></div>';
    document.body.appendChild(modal);

    modal.addEventListener('click', function (e) { if (e.target === modal) closeModal(); });
    document.getElementById('hc-live-cancel').addEventListener('click', closeModal);
    document.getElementById('hc-live-go').addEventListener('click', submitUpdate);
    document.getElementById('hc-live-pwd').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') submitUpdate();
      if (e.key === 'Escape') closeModal();
    });
  }

  function setMsg(text, cls) {
    var el = document.getElementById('hc-live-msg');
    if (!el) return;
    el.className = cls || '';
    el.textContent = text || '';
  }

  function openModal() {
    var m = document.getElementById('hc-live-modal');
    if (!m) return;
    m.classList.add('show');
    setMsg('');
    var inp = document.getElementById('hc-live-pwd');
    inp.value = '';
    setTimeout(function () { inp.focus(); }, 30);
  }

  function closeModal() {
    var m = document.getElementById('hc-live-modal');
    if (m) m.classList.remove('show');
  }

  function api(path, opts) {
    return fetch(path, Object.assign({ cache: 'no-store' }, opts || {})).then(function (r) {
      return r.text().then(function (t) {
        var data = null;
        try { data = JSON.parse(t); } catch (e) {}
        return { ok: r.ok, status: r.status, data: data };
      });
    });
  }

  function submitUpdate() {
    var inp = document.getElementById('hc-live-pwd');
    var pw = inp ? inp.value : '';
    if (!pw) { setMsg('请输入更新密码', 'warn'); return; }
    var go = document.getElementById('hc-live-go');
    var btn = document.getElementById('hc-live-btn');
    if (go) go.disabled = true;
    setMsg('正在连接本地更新服务…', '');
    if (btn) btn.classList.add('busy');

    api('/api/update/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: pw })
    }).then(function (res) {
      if (res.status === 404 || res.status === 405 || res.status === 501) {
        throw new Error('LOCAL_ONLY');
      }
      if (res.status === 403) {
        var msg = new Error('BAD_PASSWORD');
        msg.code = 403; throw msg;
      }
      if (res.status === 409) {
        var info = res.data && res.data.detail;
        if (info && info.job_id) { pollJob(info.job_id); return; }
        throw new Error((info && info.message) || '已有更新任务在运行');
      }
      if (!res.ok || !res.data || !res.data.job_id) {
        throw new Error('启动更新失败（HTTP ' + res.status + '）');
      }
      pollJob(res.data.job_id);
    }).catch(function (err) {
      if (go) go.disabled = false;
      if (btn) btn.classList.remove('busy');
      if (err.message === 'LOCAL_ONLY') {
        setMsg('当前是公网站点，不能直接写数据。\n请在本地仓库运行：\npython3 server/update_server.py\n然后打开 http://127.0.0.1:8900/ 再点实时更新。', 'warn');
      } else if (err.message === 'BAD_PASSWORD') {
        setMsg('密码不正确', 'err');
      } else {
        setMsg(err.message || '更新服务不可用', 'err');
      }
    });
  }

  function pollJob(jobId) {
    var go = document.getElementById('hc-live-go');
    var btn = document.getElementById('hc-live-btn');
    setMsg('正在检查官方公开数据…', '');
    var tries = 0;
    function tick() {
      tries++;
      api('/api/update/status/' + encodeURIComponent(jobId)).then(function (res) {
        if (!res.ok || !res.data) throw new Error('查询任务状态失败');
        var j = res.data;
        var last = (j.log && j.log.length) ? j.log[j.log.length - 1] : '';
        if (j.status === 'queued' || j.status === 'running') {
          setMsg('更新中… ' + (j.status === 'queued' ? '排队' : '正在抓取/比对') + (last ? '\n' + last.slice(0, 120) : ''), '');
          setTimeout(tick, 900);
          return;
        }
        if (go) go.disabled = false;
        if (btn) btn.classList.remove('busy');
        var r = j.result || {};
        if (j.status === 'failed' || j.returncode !== 0) {
          setMsg('更新失败：' + (r.error || (j.log && j.log.slice(-2).join(' ')) || '见服务端日志'), 'err');
          return;
        }
        if (r.changed) {
          setMsg('已发现新变化并写入：\n' + (r.headline || r.version || '') + '\n页面即将刷新。', 'ok');
          setTimeout(function () { location.reload(); }, 1400);
        } else {
          setMsg('已检查：' + (r.summary || '没有新变化') + '。\n未改动任何文件。', 'ok');
        }
      }).catch(function (e) {
        if (tries > 80) {
          if (go) go.disabled = false;
          if (btn) btn.classList.remove('busy');
          setMsg('查询超时：' + (e.message || ''), 'err');
          return;
        }
        setTimeout(tick, 1200);
      });
    }
    tick();
  }

  function showBanner(m) {
    var banner = document.getElementById('hc-live-banner');
    if (!banner || !m || !m.headline) return;
    var dismissKey = 'hc_live_banner_dismiss_' + m.version;
    try { if (localStorage.getItem(dismissKey) === '1') return; } catch (e) {}
    banner.innerHTML = '<button class="x" aria-label="关闭">✕</button>' +
      '<b>数据更新 · ' + esc(m.period || '') + '</b>　' + esc(m.headline) +
      (m.source_url ? ' <a href="' + esc(m.source_url) + '" target="_blank" rel="noopener">原文</a>' : '');
    banner.classList.add('show');
    banner.querySelector('.x').addEventListener('click', function () {
      banner.classList.remove('show');
      try { localStorage.setItem(dismissKey, '1'); } catch (e) {}
    });
  }

  function checkManifest(initial) {
    if (location.protocol === 'file:') return;
    api('data/site-manifest.json').then(function (res) {
      if (!res.ok || !res.data) return;
      var m = res.data;
      if (initial) {
        BASE_VERSION = m.version || null;
        manifestCache = m;
        showBanner(m);
        return;
      }
      if (manifestCache && m.version && manifestCache.version && m.version !== manifestCache.version) {
        var pages = m.affected_pages || [];
        if (pages.indexOf(file) >= 0) {
          manifestCache = m;
          BASE_VERSION = m.version;
          showBanner(m);
          setTimeout(function () { location.reload(); }, 600);
        }
      }
    }).catch(function () {});
  }

  function init() {
    injectStyle();
    mountBtn();
    checkManifest(true);
    setInterval(function () { checkManifest(false); }, 30000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
