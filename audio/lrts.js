
;(function () {
  'use strict';

  var SEARCH_API = 'https://fm.12311111.xyz/api/lrts/index.php';
  var CHAPTERS_API = 'https://m.lrts.me/ajax/getBookMenu';
  var AUDIO_API = 'https://fm.12311111.xyz/api/lrts/index.php';
  // 真实设备 UA 池：避免所有用户共用同一串 UA 被 WAF 归为「同类脚本」
  // 注意：UA 随机只是降低「整类被加严」的概率，挡不住单 IP 高频，频率仍靠 CONCURRENCY / PAGE_GAP 控制
  var UAS = [
    'Mozilla/5.0 (Linux; Android 13; SM-S9110) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
    'Mozilla/5.0 (Linux; Android 14; PJD110) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Mobile Safari/537.36',
    'Mozilla/5.0 (Linux; Android 12; V2134A) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Mobile Safari/537.36',
    'Mozilla/5.0 (Linux; Android 11; Redmi Note 10 Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/118.0.0.0 Mobile Safari/537.36',
    'Mozilla/5.0 (Linux; Android 13; 22021211RC) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
    'Mozilla/5.0 (Linux; Android 10; HLK-AL00) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/117.0.0.0 Mobile Safari/537.36',
    'Mozilla/5.0 (Linux; Android 13; PJZ110) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Mobile Safari/537.36',
  ];
  var LANGS = ['zh-CN,zh;q=0.9', 'zh-CN,zh;q=0.8,en;q=0.6', 'zh-CN,zh;q=0.9,en-US;q=0.8'];

  // 每个用户（每次加载源）随机挑一个真实设备 UA，并全程固定
  // 不要每次请求都换 UA：同一 IP 在几秒内出现多串 UA，比固定 UA 更像脚本
  var SESSION_UA = UAS[Math.floor(Math.random() * UAS.length)];
  var SESSION_LANG = LANGS[Math.floor(Math.random() * LANGS.length)];

  // 每次请求现生成对象，但 UA 在本进程内保持一致
  function headers() {
    return {
      'User-Agent': SESSION_UA,
      Accept: 'application/json',
      'Accept-Language': SESSION_LANG,
      Referer: 'https://m.lrts.me/',
      Origin: 'https://m.lrts.me',
      'X-Requested-With': 'XMLHttpRequest',
    };
  }

  // 服务端 pageSize 硬上限就是 50，传更大直接返回「服务器繁忙」
  var PAGE = 50;
  // 并发从 5 降到 3，页间加间隔，避免被 lrts 的 WAF 判为刷接口
  var CONCURRENCY = 3;
  var PAGE_GAP = 220;
  var MAX_PAGE = 400;
  var MAX_RETRY = 3;
  var AUDIO_KEY = '';
  var BOM = '﻿';

  function withKey(p) {
    if (AUDIO_KEY) p.key = AUDIO_KEY;
    return p;
  }

  function cleanName(s) {
    s = s || '';
    if (s.charAt(0) === BOM) s = s.slice(1);
    return s;
  }

  function delay(ms) {
    return new Promise(function (res) {
      if (typeof setTimeout === 'function') setTimeout(res, ms);
      else res();
    });
  }

  function isRetryable(msg) {
    var m = String(msg || '');
    return /非法请求|服务器繁忙|验证|频率|稍后|timeout|超时|重置/i.test(m);
  }

  // 返回 { list: [...], sections: 总集数 }
  // 关键：被风控（apiStatus != 0）必须抛错，绝不能 return []，否则上层会当成「已到最后一页」
  async function fetchChapterPage(bookId, page) {
    var resp = await http.get(CHAPTERS_API, {
      params: { bookId: String(bookId), pageNum: String(page), pageSize: String(PAGE) },
      headers: headers(),
      timeoutMs: 20000,
    });
    if (resp.status === 483) throw new Error('懒人要求验证（HTTP 483），请稍后重试');
    if (resp.status !== 200) throw new Error('HTTP ' + resp.status);

    var o;
    try {
      o = JSON.parse(resp.body);
    } catch (e) {
      throw new Error('返回非 JSON: ' + String(resp.body || '').slice(0, 80));
    }

    if (o.apiStatus && o.apiStatus !== 0) {
      var err = new Error('第 ' + page + ' 页被拒: ' + (o.msg || 'apiStatus=' + o.apiStatus));
      err.soft = isRetryable(o.msg);
      throw err;
    }

    return {
      list: o.list || [],
      sections: Number(o.sections || 0) || 0,
    };
  }

  async function fetchPageWithRetry(bookId, page) {
    var last = null;
    for (var i = 0; i <= MAX_RETRY; i++) {
      if (i > 0) await delay(400 * i * i + Math.floor(Math.random() * 200));
      try {
        return await fetchChapterPage(bookId, page);
      } catch (e) {
        last = e;
        log('章节第 ' + page + ' 页失败(' + (i + 1) + '/' + (MAX_RETRY + 1) + '): ' + e.message);
      }
    }
    throw last || new Error('第 ' + page + ' 页获取失败');
  }

  function pushChapters(out, list) {
    for (var i = 0; i < list.length; i++) {
      var it = list[i];
      if (!it.sectionId) continue;
      out.push({
        chapter_id: String(it.sectionId),
        title: cleanName(it.name),
        order: it.section || out.length + 1,
        duration: it.length || 0,
      });
    }
  }

  // 去重 + 按集数排序，避免补抓时重复
  function normalize(out) {
    var seen = {};
    var res = [];
    for (var i = 0; i < out.length; i++) {
      var c = out[i];
      if (seen[c.chapter_id]) continue;
      seen[c.chapter_id] = 1;
      res.push(c);
    }
    res.sort(function (a, b) {
      return a.order - b.order;
    });
    return res;
  }

  async function orderOf(bookId, chapterId) {
    var first = await fetchPageWithRetry(bookId, 1);
    var total = first.sections;
    var pages = total ? Math.ceil(total / PAGE) : MAX_PAGE;
    for (var page = 1; page <= pages; page++) {
      var list = page === 1 ? first.list : (await fetchPageWithRetry(bookId, page)).list;
      for (var i = 0; i < list.length; i++) {
        if (String(list[i].sectionId) === String(chapterId)) {
          return list[i].section || (page - 1) * PAGE + i + 1;
        }
      }
      await delay(PAGE_GAP);
    }
    throw new Error('未找到章节 ' + chapterId + ' 对应的集序号');
  }

  registerSource({
    id: 'l',

    async search(params) {
      var resp = await http.get(SEARCH_API, {
        params: { act: 'search', keyword: String(params.keyword || '') },
        headers: headers(),
        timeoutMs: 15000,
      });
      if (resp.status !== 200) throw new Error('搜索失败: HTTP ' + resp.status);
      log(resp.body.slice(0, 200));

      var o = JSON.parse(resp.body);
      if (o.code !== 200) throw new Error(String(o.msg || '搜索失败'));
      var list = (o.data && o.data.list) || [];
      var out = [];
      for (var i = 0; i < list.length; i++) {
        var it = list[i];
        if (!it.id) continue;
        out.push({
          id: String(it.id),
          bookTitle: it.bookTitle || '',
          bookImage: it.bookImage || '',
          bookAnchor: it.bookAnchor || '',
          bookDesc: it.bookDesc || '',
          count: it.count || 0,
        });
      }
      return out;
    },

    async chapters(params) {
      if (!params.bookId) throw new Error('缺少 bookId');
      var bookId = String(params.bookId);

      // 首页：失败直接抛（带页码和原因），不再把「被拒」当成「没有章节」
      var first = await fetchPageWithRetry(bookId, 1);
      var total = first.sections;
      if (!first.list.length) throw new Error('该专辑没有章节');

      var out = [];
      pushChapters(out, first.list);

      var pageCount = total ? Math.ceil(total / PAGE) : MAX_PAGE;
      var failed = [];
      var page = 2;

      while (page <= pageCount) {
        var batch = [];
        for (var k = 0; k < CONCURRENCY && page <= pageCount; k++) batch.push(page++);

        // 逐页串行抓：宿主把 async/await 抹成同步调用后，.then/.catch 链会直接报
        // 「not a function」，所以不用 Promise 并发写法，改成普通的 try/catch 循环。
        var res = [];
        for (var b = 0; b < batch.length; b++) {
          var pg = batch[b];
          var got = null;
          try {
            got = await fetchPageWithRetry(bookId, pg);
          } catch (e1) {
            got = null;
          }
          if (got && got.list) res.push({ page: pg, r: got });
          else res.push({ page: pg, e: 'page ' + pg + ' failed' });
        }

        var end = false;
        for (var j = 0; j < res.length; j++) {
          var x = res[j];
          if (x.e) {
            failed.push(x.page);
            continue;
          }
          var list = x.r.list;
          // 服务端明确越界时 list 为 null、sections 为 0
          if (!list.length) {
            if (x.r.sections === 0 && total) {
              end = true;
              break;
            }
            failed.push(x.page);
            continue;
          }
          pushChapters(out, list);
          if (!total && list.length < PAGE) {
            end = true;
            break;
          }
        }
        if (end) break;
        await delay(PAGE_GAP);
      }

      // 补抓失败页：只补一轮，避免无限重试把 IP 打死
      if (failed.length) {
        log('补抓失败页 ' + failed.length + ' 个: ' + failed.slice(0, 10).join(','));
        await delay(800);
        for (var f = 0; f < failed.length; f++) {
          try {
            var r2 = await fetchPageWithRetry(bookId, failed[f]);
            pushChapters(out, r2.list);
          } catch (e2) {
            log('第 ' + failed[f] + ' 页最终失败: ' + e2.message);
          }
          await delay(PAGE_GAP);
        }
      }

      var all = normalize(out);
      log('chapters 共 ' + all.length + ' 章' + (total ? ' / 服务端 ' + total : ''));

      // 和服务端总集数对账：缺章不再静默返回，否则 App 会显示「已是最新」
      if (total && all.length < total - 2) {
        throw new Error(
          '章节不完整：仅获取 ' + all.length + '/' + total + ' 章，疑似接口限流，请稍后重试'
        );
      }
      if (!all.length) throw new Error('该专辑没有章节');
      return all;
    },

    async audio(params) {
      if (!params.bookId || !params.chapterId) throw new Error('缺少 bookId / chapterId');

      var section = params.order;
      if (!section) section = await orderOf(params.bookId, params.chapterId);

      var resp = await http.get(AUDIO_API, {
        params: withKey({
          act: 'audio',
          bookId: String(params.bookId),
          section: String(section),
          opType: '1',
        }),
        headers: headers(),
        timeoutMs: 30000,
      });
      if (resp.status !== 200)
        throw new Error('音频获取失败: HTTP ' + resp.status + ',完整返回值: ' + String(resp.body));
      log(resp.body.slice(0, 200));

      var o = JSON.parse(resp.body);
      var data = o.data || {};
      if (data.error) throw new Error(String(data.error) + ',完整返回值: ' + JSON.stringify(o));
      if (!data.url) throw new Error('未找到音频URL,完整返回值: ' + JSON.stringify(o));
      // 宿主约定：audio 必须返回 { url, headers } 对象，返回裸字符串会让 App 当成「没拿到地址」
      return {
        url: String(data.url),
        headers: {
          'User-Agent': SESSION_UA,
          Referer: 'https://m.lrts.me/',
        },
      };
    },
  });
})();
