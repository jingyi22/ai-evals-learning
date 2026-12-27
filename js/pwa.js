/* pwa.js — 注册 Service Worker（只在 http/https 下注册，本地 file:// 打开时不注册） */
(function () {
  'use strict';
  if (!('serviceWorker' in navigator)) return;
  if (!/^https?:$/.test(location.protocol)) return;
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('./sw.js').catch(function () { /* 注册失败不影响使用 */ });
  });
})();
