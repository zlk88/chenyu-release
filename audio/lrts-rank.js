// 懒人听书推荐脚本（独立文件，不调用 registerSource）
// 宿主通过 l_rank.json 的 entry 调用 __rec_lrts_rank。
// 接口：GET https://www.lanrentingshu.com/api/category/getResourceList
//   entityType=1 & entityId=<分类id> & labelIds=<排序id> & pageNum & dsize
// 说明：业务错误放在 body.status（HTTP 仍 200），必须判 status === 0。
//       推荐书的 id 与 l.js 的 chapters/audio 完全通用。
;(function () {
  'use strict';

  var API = 'https://www.lanrentingshu.com/api/category/getResourceList';
  var HEADERS = {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    Accept: 'application/json',
    Referer: 'https://www.lanrentingshu.com/category/1',
  };

  // entityId: 全部分类=1；分类 id 见 lanrentingshu.com/category/1 的标签。
  // labelIds: 31000 智能排序 / 10001 最高人气 / 10002 最近更新 / 10003 最多评论
  var GROUPS = {
    hot: { entityId: '1', labelIds: '10001' },          // 全部 · 最高人气
    latest: { entityId: '1', labelIds: '10002' },       // 全部 · 最近更新
    fantasy: { entityId: '11', labelIds: '10001' },     // 玄幻奇幻
    romance: { entityId: '3020', labelIds: '10001' },   // 现代言情
    urban: { entityId: '8', labelIds: '10001' },        // 都市传说
    timetravel: { entityId: '3109', labelIds: '10001' },// 穿越架空
    ancient: { entityId: '10', labelIds: '10001' },     // 古代言情
    mystery: { entityId: '3107', labelIds: '10001' },   // 悬疑推理
    wuxia: { entityId: '14', labelIds: '10001' },       // 武侠仙侠
    campus: { entityId: '3106', labelIds: '10001' },    // 青春校园
    history: { entityId: '12', labelIds: '10001' },     // 历史幻想
    scifi: { entityId: '3021', labelIds: '10001' },     // 科幻空间
    gaming: { entityId: '9042', labelIds: '10001' },    // 网游竞技
    military: { entityId: '9041', labelIds: '10001' },  // 热血军事
    business: { entityId: '44', labelIds: '10001' },    // 官场商战
    acg: { entityId: '9287', labelIds: '10001' },       // 次元专区
  };

  var TIMEOUT_MS = 12000;
  // 该站会间歇性返回 status:500 / 483「请求验证失败」，串行重试即可恢复。
  var MAX_ATTEMPTS = 3;

  function toBooks(list) {
    var out = [];
    for (var i = 0; i < (list || []).length; i++) {
      var it = list[i];
      if (!it || !it.id || !it.name) continue;
      out.push({
        id: String(it.id),
        bookTitle: String(it.name),
        bookImage: it.cover || '',
        // 听书场景优先显示演播者
        bookAnchor: it.announcer || it.author || '',
        bookDesc: it.desc || it.recReason || '',
        count: 0,
        albumId: String(it.id),
      });
    }
    return out;
  }

  globalThis.__rec_lrts_rank = async function (params) {
    var p = params || {};
    var groupId = String(p.groupId || 'hot');
    var g = GROUPS[groupId] || GROUPS.hot;
    var page = Number(p.page || 1);
    if (!Number.isFinite(page) || page < 1) page = 1;
    var dsize = Number(p.limit || 20);
    if (!Number.isFinite(dsize) || dsize < 1 || dsize > 50) dsize = 20;

    var url = API +
      '?entityType=1' +
      '&entityId=' + encodeURIComponent(g.entityId) +
      '&pageNum=' + page +
      '&dsize=' + dsize +
      '&labelIds=' + encodeURIComponent(g.labelIds) +
      '&showFilters=0' +
      '&_t=' + timestampMs();

    var lastError;
    for (var attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        var resp = await http.get(url, { headers: HEADERS, timeoutMs: TIMEOUT_MS });
        if (resp.status !== 200) throw new Error('HTTP ' + resp.status);
        var o = JSON.parse(resp.body);
        if (o.status !== 0) throw new Error(String(o.msg || ('接口错误 status=' + o.status)));
        var books = toBooks(o.books);
        // 空页＝这个分类/这一页没有内容了，交给 App 当"到底了"处理，
        // 不要抛异常，否则页面会把 JS 堆栈当报错红字显示出来。
        if (!books.length) return [];
        return books;
      } catch (e) {
        lastError = e;
        log('[懒人] 书单请求失败(' + attempt + '/' + MAX_ATTEMPTS + '): ' +
            (e && e.message ? e.message : String(e)));
      }
    }
    throw lastError;
  };
})();
