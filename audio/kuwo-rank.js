// 酷我音乐 听书专区推荐脚本（独立文件，不调用 registerSource）
// 五个专区（喜马爆款/男频限免/女频限免/畅听爆款/起点专区）不是五个接口，
// 而是 GET /openapi/v1/tingshu/index/radio 返回的 data.child[] 里的五个模块，
// 靠 label 区分。每个模块首页只内嵌 6 本书。
// 书单里的 url 字段才是专辑 id（用于 k.js 的 kuwo-albuminfo 章节接口），
// id 只是模块内资源 id，不要用错。
;(function () {
  'use strict';

  var API = 'https://wapi.kuwo.cn/openapi/v1/tingshu/index/radio';
  var UA = 'Mozilla/5.0 (Linux; Android 12)';

  var ZONES = {
    xima: '喜马爆款',
    male_free: '男频限免',
    female_free: '女频限免',
    changting: '畅听爆款',
    qidian: '起点专区'
  };

  // 五个槽位共用同一个 feed，5 分钟内不重复请求。
  var FEED_TTL_MS = 5 * 60 * 1000;
  var _feed = null;
  var _feedAt = 0;

  function decodeEntities(s) {
    return String(s || '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&#39;/g, "'")
      .replace(/&quot;/g, '"');
  }

  async function fetchFeed() {
    var now = timestampMs();
    if (_feed && now - _feedAt < FEED_TTL_MS) return _feed;

    var url = API + '?pn=1&rn=30&platform=ar' +
      '&prod=kwplayer_ar_11.3.9.0&source=kwplayer_ar_11.3.9.0_qq.apk' +
      '&isVip=0&loginUid=0';
    var resp = await http.get(url, {
      headers: { 'User-Agent': UA, Accept: 'application/json' },
      timeoutMs: 20000
    });
    if (resp.status !== 200) throw new Error('听书首页 HTTP ' + resp.status);
    var d = JSON.parse(resp.body);
    if (d.code !== 200) throw new Error(String(d.msg || ('首页 code=' + d.code)));
    var child = (d.data || {}).child || [];
    if (!child.length) throw new Error('听书首页未返回模块');
    _feed = child;
    _feedAt = now;
    return child;
  }

  function toBooks(list) {
    var out = [];
    for (var i = 0; i < (list || []).length; i++) {
      var b = list[i];
      var albumId = String(b.url || '');
      if (!albumId || !b.name) continue;
      out.push({
        id: albumId,
        bookTitle: decodeEntities(b.name),
        // 封面原始是 http，换成 https 避免明文加载失败
        bookImage: String(b.imgUrl || '').replace(/^http:/, 'https:'),
        bookAnchor: decodeEntities(b.subtitle || ''),
        bookDesc: decodeEntities(b.desc || b.subtitle || ''),
        count: Number(b.songNum) || 0,
        albumId: albumId
      });
    }
    return out;
  }

  globalThis.__rec_kw_zone = async function (params) {
    var p = params || {};
    var groupId = String(p.groupId || 'xima');
    var label = ZONES[groupId];
    if (!label) throw new Error('未知专区: ' + groupId);

    var child = await fetchFeed();
    var zone = null;
    for (var i = 0; i < child.length; i++) {
      if (child[i] && child[i].label === label) {
        zone = child[i];
        break;
      }
    }
    if (!zone) throw new Error('未找到专区「' + label + '」');
    var books = toBooks(zone.child);
    if (!books.length) throw new Error('专区「' + label + '」暂无书籍');
    log('[酷我] ' + label + ' ' + books.length + ' 本');
    return books;
  };
})();
