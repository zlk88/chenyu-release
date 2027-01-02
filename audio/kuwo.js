;(function () {
  'use strict';

  var SUPABASE_BASE = 'https://backend.appmiaoda.com/projects/supabase345057433544081408';
  var SUPABASE_KEY =
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJhdWQiOiJhdXRoZW50aWNhdGVkIiwiZXhwIjoyMTAxNjk1MzAzLCJpc3MiOiJzdXBhYmFzZSIsInJvbGUiOiJhbm9uIiwic3ViIjoiYW5vbiJ9.d_zv-NO7ifqZtHZHdEFYo0Kaxldn9NeW7Yy4YmHnsnc';
  var PLAY_HOST = 'http://115.190.207.125';
  var UA_WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)';
  var UA_ANDROID = 'Mozilla/5.0 (Linux; Android 12)';

  function edgeHeaders() {
    return { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + SUPABASE_KEY };
  }

  function decodeEntities(s) {
    s = String(s || '');
    s = s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
    s = s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'");
    return s;
  }

  function parseLooseJson(text) {
    try {
      return JSON.parse(text);
    } catch (e) {
      return JSON.parse(String(text).replace(/'/g, '"'));
    }
  }

  function tryParseJson(text) {
    try {
      return JSON.parse(text);
    } catch (e) {
      return { _raw: String(text).slice(0, 500) };
    }
  }

  function sleepMs(ms) {
    // 宿主把 setTimeout 映射成"立即执行回调 + 线程等待"，这里只借它做退避延时
    setTimeout(function () {}, ms || 0);
  }

  function isOk(status) {
    return status >= 200 && status < 300;
  }

  function qualityOrder(q) {
    var base = ['128', '320', 'flac'];
    var i = base.indexOf(String(q || '128'));
    if (i < 0) i = 0;
    var after = base.slice(i + 1);
    var before = base.slice(0, i).reverse();
    return [String(q || '128')].concat(after, before);
  }

    // ===== KuwoDES（酷我自定义 DES 变体，key=ylzsxkwm，非标准 S-box/E 表）=====
  // 从 App 逆向移植（BigInt 实现，64 位块小端序，无论尾块是否满 8 字节都会多加密一个块）
  var KW_KEY = [121, 108, 122, 115, 120, 107, 119, 109];
  function kwBitTransform(arr, n, l) {
    var out = 0n;
    for (var i = 0; i < n; i++) {
      if (arr[i] < 0) continue;
      if ((BigInt(arr[i]) & l) !== 0n) out |= (1n << BigInt(i));
    }
    return out;
  }
  var KW_MASKS = (function () {
    var t = [];
    for (var i = 0; i < 63; i++) t.push(1n << BigInt(i));
    // 与 App 一致：位 63 的掩码是负数（Python int 补码语义），符号会传播进后续异或
    t.push(-0x8000000000000000n);
    return t;
  })();
  function kwBT(arr, n, l) {
    var out = 0n;
    for (var i = 0; i < n; i++) {
      var idx = arr[i];
      if (idx < 0) continue;
      if ((KW_MASKS[idx] & l) !== 0n) out |= KW_MASKS[i];
    }
    return out;
  }
  function kwSubKeys(key64, jArr) {
    var m = [0, 1048577, 3145731];
    var ls = [1, 1, 2, 2, 2, 2, 2, 2, 1, 2, 2, 2, 2, 2, 2, 1];
    var pc2 = [13, 16, 10, 23, 0, 4, -1, -1, 2, 27, 14, 5, 20, 9, -1, -1, 22, 18, 11, 3, 25, 7, -1, -1, 15, 6, 26, 19, 12, 1, -1, -1, 40, 51, 30, 36, 46, 54, -1, -1, 29, 39, 50, 44, 32, 47, -1, -1, 43, 48, 38, 55, 33, 52, -1, -1, 45, 41, 49, 35, 28, 31, -1, -1];
    var pc1 = [56, 48, 40, 32, 24, 16, 8, 0, 57, 49, 41, 33, 25, 17, 9, 1, 58, 50, 42, 34, 26, 18, 10, 2, 59, 51, 43, 35, 62, 54, 46, 38, 30, 22, 14, 6, 61, 53, 45, 37, 29, 21, 13, 5, 60, 52, 44, 36, 28, 20, 12, 4, 27, 19, 11, 3];
    var k56 = kwBT(pc1, 56, key64);
    for (var i = 0; i < 16; i++) {
      var mv = BigInt(m[ls[i]]);
      k56 = ((k56 & ~mv) >> BigInt(ls[i])) | ((mv & k56) << BigInt(28 - ls[i]));
      jArr[i] = kwBT(pc2, 64, k56);
    }
  }
  var KW_SBOX = [
    [14, 4, 3, 15, 2, 13, 5, 3, 13, 14, 6, 9, 11, 2, 0, 5, 4, 1, 10, 12, 15, 6, 9, 10, 1, 8, 12, 7, 8, 11, 7, 0, 0, 15, 10, 5, 14, 4, 9, 10, 7, 8, 12, 3, 13, 1, 3, 6, 15, 12, 6, 11, 2, 9, 5, 0, 4, 2, 11, 14, 1, 7, 8, 13],
    [15, 0, 9, 5, 6, 10, 12, 9, 8, 7, 2, 12, 3, 13, 5, 2, 1, 14, 7, 8, 11, 4, 0, 3, 14, 11, 13, 6, 4, 1, 10, 15, 3, 13, 12, 11, 15, 3, 6, 0, 4, 10, 1, 7, 8, 4, 11, 14, 13, 8, 0, 6, 2, 15, 9, 5, 7, 1, 10, 12, 14, 2, 5, 9],
    [10, 13, 1, 11, 6, 8, 11, 5, 9, 4, 12, 2, 15, 3, 2, 14, 0, 6, 13, 1, 3, 15, 4, 10, 14, 9, 7, 12, 5, 0, 8, 7, 13, 1, 2, 4, 3, 6, 12, 11, 0, 13, 5, 14, 6, 8, 15, 2, 7, 10, 8, 15, 4, 9, 11, 5, 9, 0, 14, 3, 10, 7, 1, 12],
    [7, 10, 1, 15, 0, 12, 11, 5, 14, 9, 8, 3, 9, 7, 4, 8, 13, 6, 2, 1, 6, 11, 12, 2, 3, 0, 5, 14, 10, 13, 15, 4, 13, 3, 4, 9, 6, 10, 1, 12, 11, 0, 2, 5, 0, 13, 14, 2, 8, 15, 7, 4, 15, 1, 10, 7, 5, 6, 12, 11, 3, 8, 9, 14],
    [2, 4, 8, 15, 7, 10, 13, 6, 4, 1, 3, 12, 11, 7, 14, 0, 12, 2, 5, 9, 10, 13, 0, 3, 1, 11, 15, 5, 6, 8, 9, 14, 14, 11, 5, 6, 4, 1, 3, 10, 2, 12, 15, 0, 13, 2, 8, 5, 11, 8, 0, 15, 7, 14, 9, 4, 12, 7, 10, 9, 1, 13, 6, 3],
    [12, 9, 0, 7, 9, 2, 14, 1, 10, 15, 3, 4, 6, 12, 5, 11, 1, 14, 13, 0, 2, 8, 7, 13, 15, 5, 4, 10, 8, 3, 11, 6, 10, 4, 6, 11, 7, 9, 0, 6, 4, 2, 13, 1, 9, 15, 3, 8, 15, 3, 1, 14, 12, 5, 11, 0, 2, 12, 14, 7, 5, 10, 8, 13],
    [4, 1, 3, 10, 15, 12, 5, 0, 2, 11, 9, 6, 8, 7, 6, 9, 11, 4, 12, 15, 0, 3, 10, 5, 14, 13, 7, 8, 13, 14, 1, 2, 13, 6, 14, 9, 4, 1, 2, 14, 11, 13, 5, 0, 1, 10, 8, 3, 0, 11, 3, 5, 9, 4, 15, 2, 7, 8, 12, 15, 10, 7, 6, 12],
    [13, 7, 10, 0, 6, 9, 5, 15, 8, 4, 3, 10, 11, 14, 12, 5, 2, 11, 9, 6, 15, 12, 0, 3, 4, 1, 14, 13, 1, 2, 7, 8, 1, 2, 12, 15, 10, 4, 0, 3, 13, 14, 6, 9, 7, 8, 9, 6, 15, 1, 5, 12, 3, 10, 14, 5, 8, 7, 11, 0, 4, 13, 2, 11]
  ];
  function kwFeistel(jArr, blk) {
    var ip = [57, 49, 41, 33, 25, 17, 9, 1, 59, 51, 43, 35, 27, 19, 11, 3, 61, 53, 45, 37, 29, 21, 13, 5, 63, 55, 47, 39, 31, 23, 15, 7, 56, 48, 40, 32, 24, 16, 8, 0, 58, 50, 42, 34, 26, 18, 10, 2, 60, 52, 44, 36, 28, 20, 12, 4, 62, 54, 46, 38, 30, 22, 14, 6];
    var e = [31, 0, 1, 2, 3, 4, -1, -1, 3, 4, 5, 6, 7, 8, -1, -1, 7, 8, 9, 10, 11, 12, -1, -1, 11, 12, 13, 14, 15, 16, -1, -1, 15, 16, 17, 18, 19, 20, -1, -1, 19, 20, 21, 22, 23, 24, -1, -1, 23, 24, 25, 26, 27, 28, -1, -1, 27, 28, 29, 30, 31, 30, -1, -1];
    var p = [15, 6, 19, 20, 28, 11, 27, 16, 0, 14, 22, 25, 4, 17, 30, 9, 1, 7, 23, 13, 31, 26, 2, 8, 18, 12, 29, 5, 21, 10, 3, 24];
    var ip1 = [39, 7, 47, 15, 55, 23, 63, 31, 38, 6, 46, 14, 54, 22, 62, 30, 37, 5, 45, 13, 53, 21, 61, 29, 36, 4, 44, 12, 52, 20, 60, 28, 35, 3, 43, 11, 51, 19, 59, 27, 34, 2, 42, 10, 50, 18, 58, 26, 33, 1, 41, 9, 49, 17, 57, 25, 32, 0, 40, 8, 48, 16, 56, 24];
    var p64 = kwBT(ip, 64, blk);
    var s0 = p64 & 0xFFFFFFFFn;
    var s1 = (p64 & -0x100000000n) >> 32n;
    var v = 0n;
    for (var i = 0; i < 16; i++) {
      var r = kwBT(e, 64, s1) ^ jArr[i];
      var u = 0n;
      for (var b = 7; b >= 0; b--) {
        u <<= 4n;
        u |= BigInt(KW_SBOX[b][Number((r >> BigInt(b * 8)) & 0xFFn)]);
      }
      r = kwBT(p, 32, u);
      var q = s0;
      s0 = s1;
      s1 = q ^ r;
      v = s0;
    }
    s0 = s1; s1 = v;
    var out = (s0 & 0xFFFFFFFFn) | ((s1 << 32n) & -0x100000000n);
    return kwBT(ip1, 64, out);
  }
  function kuwoDesEncrypt(msgBytes) {
    var key64 = 0n;
    for (var i = 0; i < 8; i++) key64 |= BigInt(KW_KEY[i]) << BigInt(i * 8);
    var jArr = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    kwSubKeys(key64, jArr);
    var i5 = Math.floor(msgBytes.length / 8);
    var outBytes = [];
    for (var blk = 0; blk <= i5; blk++) { // 与 App 一致：总是多加密一个尾块（补零）
      var v = 0n;
      for (var j = 0; j < 8; j++) {
        var by = (blk * 8 + j) < msgBytes.length ? msgBytes[blk * 8 + j] : 0;
        v |= BigInt(by) << BigInt(j * 8);
      }
      var enc = kwFeistel(jArr, v);
      for (j = 0; j < 8; j++) outBytes.push(Number((enc >> BigInt(j * 8)) & 0xFFn));
    }
    return b64EncodeBytes(new Uint8Array(outBytes));
  }

  // ===== 官方音频直链：audiobookpay 拿 token → KuwoDES 加密 → mobi.s 取 surl =====
  // 逆向自酷我音乐 11.3.9 听书播放（2026-12 验证 rid=92287473 拿到 854s 完整音频）
  // 关键约束：明文 source 必须为 kwradio_ar_6.0.0.9_B_jiakong_vh.apk，否则降级为 11s 提示音
  var KW_AUDIO_SOURCE = 'kwradio_ar_6.0.0.9_B_jiakong_vh.apk';
  var KW_USER_ENC = 'WRBFCmwGDVJuCAYbCkFAWA%3D%3D'; // 设备加密标识（a.p 用）

  async function fetchOfficialAudio(rid) {
    // 1) 取播放 token
    var tsMs = Date.now();
    var apUrl = 'http://audiobookpay.kuwo.cn/a.p?' + [
      'clienttimestamp=' + tsMs, 'loginUid=0', 'loginSid=',
      'ver=11.3.9.0', 'apiversion=3', 'source=kwplayer_ar_11.3.9.0_qq.apk',
      'user=' + KW_USER_ENC, 'android_id=' + KW_USER_ENC,
      'kwapp=1', 'op=query', 'action=play', 'ids=' + rid,
      'checkpoint=0', 'freemode=0', 'jfencv=user%2Candroid_id'
    ].join('&');
    var r1;
    try {
      r1 = await http.get(apUrl.replace('http://', 'https://'), { headers: { 'User-Agent': 'okhttp/3.10.0' }, timeoutMs: 12000 });
    } catch (ehttps) {
      log('audiobookpay https 失败，改走 http: ' + String((ehttps && ehttps.message) || ehttps).slice(0, 80));
      r1 = await http.get(apUrl, { headers: { 'User-Agent': 'okhttp/3.10.0' }, timeoutMs: 12000 });
    }
    if (!isOk(r1.status)) throw new Error('audiobookpay HTTP ' + r1.status);
    var j1 = tryParseJson(r1.body);
    var song = (j1 && j1.songs && j1.songs[String(rid)]) || null;
    if (!song || !song.token || !song.token.H) throw new Error('audiobookpay 无token: ' + String(r1.body).slice(0, 200));
    var tokenH = song.token.H;
    var tokenBcms = song.token.BCMS || '';
    var ts = j1.timestamp || Math.floor(Date.now() / 1000);

    // 2) KuwoDES 加密查询串 → mobi.s 换直链
    var plain = 'Url :&type=convert_url_with_sign&source=' + KW_AUDIO_SOURCE +
      '&user=0&br=128kmp3&format=ogg|mp3|aac&sig=0&rid=' + rid +
      '&priority=bitrate&network=WIFI&localUid=0&mode=prefetch&token=' + tokenH +
      '&bc_token=' + tokenBcms + '&timestamp=' + ts +
      '&uid=0&downloadPay=111111111111&playPay=111111111111&payUid=null&isstar=true&surl=1&apiv=1';
    var q = kuwoDesEncrypt(utf8StrToBytes(plain));
    var r2 = await http.get('https://nmsearch.kuwo.cn/mobi.s?f=kuwo&q=' + encodeURIComponent(q), {
      headers: { 'User-Agent': 'okhttp/3.10.0' }, timeoutMs: 15000
    });
    var j2 = tryParseJson(r2.body);
    var d2 = (j2 && j2.data) || {};
    if (j2.code !== 200 || !d2.surl) throw new Error('mobi.s 无直链 code=' + j2.code + ' ' + String(r2.body).slice(0, 200));
    return { url: String(d2.surl), duration: Number(d2.duration) || 0, bitrate: String(d2.bitrate || '') };
  }

  function utf8StrToBytes(s) {
    var out = [];
    for (var i = 0; i < s.length; i++) {
      var c = s.codePointAt(i);
      if (c > 0xffff) i++;
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
      else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return out;
  }

  // ===== 章节排序：酷我 albuminfo/r.s 返回最新章节在前（倒序），按标题集数升序纠正 =====
  function chapterNumOf(title) {
    var m = /第\s*(\d+)\s*[集章话回节]/.exec(String(title || ''));
    return m ? parseInt(m[1], 10) : null;
  }
  function sortChapters(list) {
    if (!list || list.length < 2) return list;
    var nums = list.map(function (c) { return chapterNumOf(c.title); });
    var allNum = nums.every(function (n) { return n !== null; });
    var sorted;
    if (allNum) {
      // 全部标题含"第X集/章"：按集数升序（稳定排序，带原下标）
      var idx = list.map(function (c, i) { return i; });
      idx.sort(function (a, b) { return nums[a] - nums[b]; });
      sorted = idx.map(function (i) { return list[i]; });
    } else if (typeof list[0].order === 'number' || typeof list[0].track === 'number') {
      sorted = list.slice().sort(function (a, b) { return (Number(a.order != null ? a.order : a.track) || 0) - (Number(b.order != null ? b.order : b.track) || 0); });
    } else {
      return list; // 无任何顺序依据，保持上游原序
    }
    for (var i = 0; i < sorted.length; i++) sorted[i].order = i + 1;
    return sorted;
  }

  registerSource({
    id: 'k',

    async search(params) {
      var keyword = String((params && params.keyword) || '').trim();
      if (!keyword) throw new Error('缺少搜索关键词');
      var page = parseInt(params.page, 10) || 1;
      var limit = parseInt(params.limit, 10) || 20;
      var attempts = [];

      // 链路1（首选）：酷我官方搜索 r.s album（App 同款，2026-12 抓包验证，召回含正主书）
      // 响应为标准双引号 JSON，直接 JSON.parse；勿做单引号替换（简介含 ASCII 引号会崩）
      try {
        var pn = Math.max(0, page - 1); // 执行器 page 从 1 起，接口 pn 从 0 起
        var kwUrl = 'https://search.kuwo.cn/r.s?' + [
          'client=kt', 'all=' + encodeURIComponent(keyword),
          'pn=' + pn, 'rn=' + Math.max(10, limit),
          'uid=0', 'ver=kwplayer_ar_11.3.9.0', 'ft=album', 'correct=1',
          'vipver=1', 'show_copyright_off=1', 'isstar=1', 'starver=1',
          'newsearch=1', 'newver=3', 'searchNo=' + Date.now(),
          'cluster=0', 'encoding=utf8', 'rformat=json', 'mobi=1',
          'strategy=2012', 'presell=1', 'sortby=0'
        ].join('&');
        var kwResp = await http.get(kwUrl, {
          headers: { 'User-Agent': 'okhttp/3.10.0' }, timeoutMs: 20000,
        });
        if (!isOk(kwResp.status)) throw new Error('HTTP ' + kwResp.status);
        var kwData = JSON.parse(kwResp.body);
        var albums = kwData.albumlist || [];
        var books = albums.map(function (a) {
          return {
            id: String(a.albumid || a.DC_TARGETID || a.id || ''),
            bookTitle: decodeEntities(a.name || '').trim(),
            bookImage: String(a.hts_img || a.img || '').replace(/^http:/, 'https:'),
            bookAnchor: decodeEntities(a.artist || '').trim(),
            bookDesc: decodeEntities(a.info || '').trim(),
            heat: Number(a.playcnt) || '',
            count: parseInt(a.musiccnt, 10) || 0,
            albumId: String(a.albumid || a.DC_TARGETID || a.id || ''),
          };
        }).filter(function (b) { return b.id && b.bookTitle; });
        if (!books.length) throw new Error('无搜索结果');
        log('[酷我] 官方搜索『' + keyword + '』第' + page + '页 ' + books.length + ' 本');
        return books;
      } catch (e0) {
        attempts.push({ channel: 'official-r.s', error: String((e0 && e0.message) || e0) });
      }

      // 链路2（备用）：Supabase Edge 中转
      var resp = await http.get(SUPABASE_BASE + '/functions/v1/kuwo-search', {
        params: { keyword: keyword, pn: page, rn: limit },
        headers: edgeHeaders(),
        timeoutMs: 20000,
      });
      if (!isOk(resp.status)) {
        throw new Error('搜索失败: HTTP ' + resp.status + ',完整返回值: ' + String(resp.body).slice(0, 500) + ' | 各链路: ' + JSON.stringify(attempts));
      }
      var data = tryParseJson(resp.body);
      var books2 = data.books || [];
      return books2.map(function (b) {
        return {
          id: String(b.id),
          bookTitle: decodeEntities(b.title || b.name || ''),
          bookImage: b.cover || '',
          bookAnchor: decodeEntities(b.author || b.narrator || ''),
          bookDesc: decodeEntities(b.description || '').trim(),
          heat: b.listeners || '',
          albumId: String(b.id),
        };
      });
    },

    async chapters(params) {
      var albumId = String((params && (params.albumId || params.bookId)) || '').trim();
      if (!albumId) throw new Error('缺少专辑ID(bookId)');

      var out = [];
      try {
        var resp = await http.get(SUPABASE_BASE + '/functions/v1/kuwo-albuminfo', {
          params: { albumId: albumId },
          headers: edgeHeaders(),
          timeoutMs: 25000,
        });
        if (isOk(resp.status)) {
          var data = tryParseJson(resp.body);
          var list = data.chapters || [];
          for (var i = 0; i < list.length; i++) {
            var c = list[i];
            out.push({
              chapter_id: String(c.id),
              title: decodeEntities(c.title || c.name || ''),
              order: i + 1,
              duration: Number(c.duration) || 0,
              albumId: albumId,
            });
          }
        }
      } catch (e) {
        log('kuwolisten: Edge albuminfo 失败 ' + String((e && e.message) || e));
      }
      if (out.length) return sortChapters(out);

      var first = parseLooseJson(
        String(
          (
            await http.get('https://search.kuwo.cn/r.s', {
              params: { stype: 'albuminfo', albumid: albumId, pn: 0, rn: 100 },
              headers: { 'User-Agent': UA_WIN },
              timeoutMs: 20000,
            })
          ).body
        )
      );
      var musiclist = first.musiclist || [];
      var songnum = parseInt(first.songnum, 10) || musiclist.length;
      var pages = Math.ceil(songnum / 100);
      for (var pn = 1; pn < pages; pn++) {
        try {
          var part = parseLooseJson(
            String(
              (
                await http.get('https://search.kuwo.cn/r.s', {
                  params: { stype: 'albuminfo', albumid: albumId, pn: pn, rn: 100 },
                  headers: { 'User-Agent': UA_WIN },
                  timeoutMs: 20000,
                })
              ).body
            )
          );
          musiclist = musiclist.concat(part.musiclist || []);
        } catch (e) {
          log('kuwolisten: r.s 第' + pn + '页失败 ' + String((e && e.message) || e));
        }
      }
      if (!musiclist.length) {
        throw new Error('章节获取失败,完整返回值: ' + JSON.stringify({ songnum: songnum, musiclist: musiclist }).slice(0, 800));
      }
      // r.s 按 track 升序预排（酷我返回最新章节在前），再统一走集数感知排序
      musiclist.sort(function (a, b) { return (parseInt(a.track, 10) || 0) - (parseInt(b.track, 10) || 0); });
      var seen = {};
      for (var k = 0; k < musiclist.length; k++) {
        var m = musiclist[k];
        var rid = String(m.id || '');
        if (!rid || seen[rid]) continue;
        seen[rid] = 1;
        out.push({
          chapter_id: rid,
          title: decodeEntities(m.name || m.songname || '').trim(),
          order: parseInt(m.track, 10) || k + 1,
          duration: parseInt(m.duration, 10) || 0,
          albumId: albumId,
        });
      }
      return sortChapters(out);
    },

  async audio(params) {
      var rid = String((params && (params.chapterId || params.rid)) || '').trim();
      if (!rid) throw new Error('缺少章节ID(chapterId)');
      var quality = String((params && params.quality) || '128');
      var attempts = [];

      // 官方链路（App 同款）：audiobookpay 拿 token → KuwoDES → mobi.s 直链
      // 官方 token 服务第一次常常回「登录已过期」，同一集紧接着重取就正常，
      // 所以官方链路自己重试 3 次，别直接掉到后面的备用通道（备用通道本身就是坏的）。
      var official = null;
      for (var oa = 1; oa <= 3; oa++) {
        try {
          official = await fetchOfficialAudio(rid);
          if (official && official.url && String(official.url).indexOf('http') === 0) {
            log('audio 官方直链(' + oa + '/3) ' + String(official.url).slice(0, 80) + ' (' + official.duration + 's)');
            return { url: official.url, headers: { 'User-Agent': 'okhttp/3.10.0' } };
          }
          attempts.push({ channel: 'official', response: official });
        } catch (e0) {
          attempts.push({ channel: 'official', error: String((e0 && e0.message) || e0) });
          log('audio 官方链路失败(' + oa + '/3): ' + String((e0 && e0.message) || e0).slice(0, 120));
        }
        await sleepMs(700 * oa);
      }

      // 备用：旧 Edge 中转
      try {
        var resp = await http.get(SUPABASE_BASE + '/functions/v1/kuwo-play', {
          params: { rid: rid, quality: quality, host: PLAY_HOST },
          headers: edgeHeaders(),
          timeoutMs: 15000,
        });
        var data = tryParseJson(resp.body);
        if (isOk(resp.status) && data && data.url) {
          return { url: String(data.url) };
        }
        attempts.push({ channel: 'edge-kuwo-play', status: resp.status, response: data });
      } catch (e) {
        attempts.push({ channel: 'edge-kuwo-play', error: String((e && e.message) || e) });
      }

      // 第三方 kuwo.php 通道已确认 503、也不再使用，直接去掉
      log('audio 全通道失败: ' + JSON.stringify(attempts).slice(0, 300));
      // 只给一句人话，别把兜底通道（Edge/旧中转）的报错原文当结论甩给用户
      var lastMsg = '';
      for (var i2 = 0; i2 < attempts.length; i2++) {
        var a2 = attempts[i2];
        var m2 = String(a2.error || (a2.response && (a2.response.msg || a2.response.message)) || '');
        if (m2) { lastMsg = m2; break; }
      }
      var isPay = /登录|过期|会员|svip/i.test(lastMsg);
      throw new Error(isPay
        ? '这集是酷我付费/会员内容，或者酷我这次没给直链，换一集或换个源试试'
        : '酷我这集没取到音频地址，重试一下或换一集');
    },
  });
})();
