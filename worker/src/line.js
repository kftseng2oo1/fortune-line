/* LINE Messaging API：簽章驗證、回覆、Flex 卡片 */
const API = 'https://api.line.me/v2/bot';

function b64(buf) {
  let s = '';
  const a = new Uint8Array(buf);
  for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i]);
  return btoa(s);
}

/* x-line-signature = base64(HMAC-SHA256(channelSecret, body)) */
export async function verifySignature(secret, body, signature) {
  if (!secret || !signature) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = b64(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)));
  if (mac.length !== signature.length) return false;
  let diff = 0;
  for (let i = 0; i < mac.length; i++) diff |= mac.charCodeAt(i) ^ signature.charCodeAt(i);
  return diff === 0;
}

/* Reply API 不計入訊息則數；免費版只用這個 */
export async function reply(env, replyToken, messages) {
  const r = await fetch(API + '/message/reply', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + String(env.LINE_CHANNEL_ACCESS_TOKEN || '').trim() },
    body: JSON.stringify({ replyToken, messages: messages.slice(0, 5) })
  });
  if (!r.ok) console.error('reply failed', r.status, await r.text());
  else console.log('已回覆 ' + messages.length + ' 則訊息');
  return r.ok;
}

/* 「輸入中」動畫（免費、不計則數）：AI 回答要等十幾秒，先讓使用者知道有在處理 */
export async function loading(env, chatId, seconds) {
  try {
    const r = await fetch(API + '/chat/loading/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + String(env.LINE_CHANNEL_ACCESS_TOKEN || '').trim() },
      body: JSON.stringify({ chatId, loadingSeconds: seconds || 30 })
    });
    if (!r.ok) console.warn('loading failed', r.status);
  } catch (e) { console.warn('loading failed', e && e.message); }
}

export const liffUrl = env => 'https://liff.line.me/' + env.LIFF_ID;

/* 長輩友善：Flex 卡片無法用手指縮放（LINE 的限制），所以
 * 1. 卡片用最寬的 giga 尺寸
 * 2. 所有字級往上調一級
 * 3. 開啟 scaling：文字會跟著 LINE「設定 → 聊天 → 字型大小」一起放大 */
const SIZE_UP = { xxs: 'xs', xs: 'sm', sm: 'md', md: 'lg', lg: 'xl', xl: 'xxl', xxl: '3xl' };
export function largePrint(node) {
  if (Array.isArray(node)) { node.forEach(largePrint); return node; }
  if (!node || typeof node !== 'object') return node;
  if (node.type === 'bubble') node.size = 'giga';
  if (node.type === 'text' || node.type === 'button') {
    node.scaling = true;
    if (node.type === 'text') node.size = SIZE_UP[node.size || 'md'] || node.size;
  }
  for (const k of ['contents', 'header', 'body', 'footer', 'hero']) if (node[k]) largePrint(node[k]);
  return node;
}

export function text(t, quick) {
  const m = { type: 'text', text: t };
  if (quick) m.quickReply = { items: quick };
  return m;
}
export const qr = (label, data, displayText) => ({ type: 'action', action: { type: 'postback', label, data, displayText: displayText || label } });
export const qrUri = (label, uri) => ({ type: 'action', action: { type: 'uri', label, uri } });

export function menuQuick(env) {
  return [qr('今日運勢', 'action=today'), qr('問事占卜', 'action=divine'), qr('🪔 阿拉燈', 'action=lamp', '請教阿拉燈'), qr('我的命盤', 'action=chart'), qrUri('設定生日', liffUrl(env)), qr('資料與隱私', 'action=privacy')];
}

const STAR_COLOR = { 5: '#C0392B', 4: '#D35400', 3: '#8E7A3E', 2: '#5D6D7E', 1: '#4A5568' };
const WEEK = ['日', '一', '二', '三', '四', '五', '六'];

function row(label, value) {
  return {
    type: 'box', layout: 'baseline', spacing: 'md', contents: [
      { type: 'text', text: label, size: 'sm', color: '#8C8C8C', flex: 2 },
      { type: 'text', text: value || '—', size: 'sm', color: '#333333', flex: 7, wrap: true }
    ]
  };
}

/* 今日運勢卡片 */
export function fortuneFlex(env, { daily, features, reading, colors, hua, astro, quote, tarot, dharma }) {
  const huaOne = k => k + ' ' + hua[k].star + (hua[k].palace ? '→' + hua[k].palace.replace('宮', '') : '');
  const huaText = huaOne('祿') + '　' + huaOne('權') + '\n' + huaOne('科') + '　' + huaOne('忌');   /* 固定兩行，字放大後不會斷在中間 */
  const [y, m, d] = daily.date.split('-').map(Number);
  const wd = WEEK[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  const s = features.stars;
  const starText = '★'.repeat(s) + '☆'.repeat(5 - s);
  const ziweiBubble = {
      type: 'bubble',
      header: {
        type: 'box', layout: 'vertical', backgroundColor: '#FBF6EC', paddingAll: '16px', contents: [
          { type: 'text', text: '紫微斗數', size: 'xxs', color: '#8E6B2F', weight: 'bold' },
          { type: 'text', text: m + '/' + d + '（' + wd + '）今日運勢', weight: 'bold', size: 'lg', color: '#3A2E1F' },
          { type: 'text', text: '流日 ' + daily.dayGz + '・農曆' + daily.lunar, size: 'xs', color: '#8C7B5E', margin: 'sm' },
          { type: 'text', text: '流日命宮在你的' + features.dayMing + '（' + features.dayMingStars + '）', size: 'xs', color: '#8C7B5E', wrap: true }
        ]
      },
      body: {
        type: 'box', layout: 'vertical', spacing: 'md', paddingAll: '16px', contents: [
          { type: 'text', text: starText, size: 'xl', color: STAR_COLOR[s] },
          { type: 'text', text: reading, wrap: true, size: 'md', color: '#333333', lineSpacing: '6px' },
          { type: 'separator', margin: 'lg' },
          {
            type: 'box', layout: 'vertical', spacing: 'sm', margin: 'lg', contents: [
              row('四化', huaText),
              ...(luckyCats(astro).length ? [{
                type: 'box', layout: 'baseline', spacing: 'md', contents: [
                  { type: 'text', text: '星座加分', size: 'sm', color: '#4A6FA5', weight: 'bold', flex: 2 },
                  { type: 'text', text: '今日幸運：' + luckyCats(astro).map(c => c.n).join('、'), size: 'sm', color: '#4A6FA5', weight: 'bold', flex: 7, wrap: true }
                ]
              }] : []),
              row('宜', daily.yi.join('、')),
              row('忌', daily.ji.join('、')),
              row('幸運色', colors.join('、')),
              row('喜神', daily.xiPos)
            ]
          },
          { type: 'text', text: '僅供參考，重要決定請依實際情況判斷', size: 'xxs', color: '#AAAAAA', margin: 'lg' }
        ]
      },
      footer: {
        type: 'box', layout: 'horizontal', spacing: 'sm', contents: [
          { type: 'button', style: 'secondary', height: 'sm', action: { type: 'postback', label: '我的命盤', data: 'action=chart', displayText: '我的命盤' } },
          { type: 'button', style: 'link', height: 'sm', action: { type: 'uri', label: '完整排盤', uri: env.ZIWEI_APP_URL || 'https://kftseng2oo1.github.io/z1/' } }
        ]
      }
  };
  const altText = m + '/' + d + ' 今日運勢 ' + starText + '：' + reading.slice(0, 40);
  const bubbles = [ziweiBubble];
  if (astro) bubbles.push(astroBubble(env, astro, quote));
  if (tarot) bubbles.push(tarotBubble(env, tarot));
  if (dharma) bubbles.push(dharmaBubble(env, dharma));
  if (bubbles.length === 1) return { type: 'flex', altText, contents: largePrint(ziweiBubble) };
  return { type: 'flex', altText, contents: largePrint({ type: 'carousel', contents: bubbles }) };
}

/* 星座 4 顆星以上的分項 = 今日幸運面向，用來替紫微「加分」，而不是互相矛盾 */
export function luckyCats(astro) {
  if (!astro) return [];
  /* 只標 5 顆星、最多兩項：約三分之一的日子會出現，保持「幸運」的稀有感 */
  return astro.cats.filter(c => c.st >= 5).slice().sort((x, y) => y.v - x.v).slice(0, 2)
    .sort((x, y) => astro.cats.indexOf(x) - astro.cats.indexOf(y));
}

/* 第二張：西洋星座參考（沿用 Astro 算法，只給分項、不給總分，讓紫微當主角）＋心靈小語 */
function astroBubble(env, a, quote) {
  const lucky = luckyCats(a);
  const catRow = c => ({
    type: 'box', layout: 'vertical', spacing: 'xs', contents: [
      {
        type: 'box', layout: 'baseline', contents: [
          { type: 'text', text: c.n, size: 'sm', weight: 'bold', color: '#3A2E1F', flex: 0 },
          ...(lucky.indexOf(c) >= 0 ? [{ type: 'text', text: '今日幸運', size: 'xxs', color: '#4A6FA5', weight: 'bold', flex: 0, margin: 'md' }] : []),
          { type: 'text', text: '★'.repeat(c.st) + '☆'.repeat(5 - c.st), size: 'sm', color: '#8E6B2F', align: 'end' }
        ]
      },
      { type: 'text', text: c.t, size: 'xs', color: '#555555', wrap: true }
    ]
  });
  return {
    type: 'bubble',
    header: {
      type: 'box', layout: 'vertical', backgroundColor: '#EEF2F8', paddingAll: '16px', contents: [
        { type: 'text', text: '西洋星座參考', size: 'xxs', color: '#4A6FA5', weight: 'bold' },
        { type: 'text', text: a.sign.g + ' ' + a.sign.n + (a.blood ? '・' + a.blood + ' 型' : ''), weight: 'bold', size: 'lg', color: '#2A3550' },
        { type: 'text', text: a.moon, size: 'xs', color: '#5D6D7E', wrap: true, margin: 'sm' }
      ]
    },
    body: {
      type: 'box', layout: 'vertical', spacing: 'md', paddingAll: '16px', contents: [
        ...a.cats.map(catRow),
        ...(a.bloodTip ? [{ type: 'text', text: a.bloodTip, size: 'xs', color: '#4A6FA5', wrap: true }] : []),
        { type: 'separator', margin: 'lg' },
        {
          type: 'box', layout: 'vertical', margin: 'lg', paddingAll: '12px', backgroundColor: '#FBF6EC', cornerRadius: '10px', contents: [
            { type: 'text', text: '今日心靈小語', size: 'xxs', color: '#8E6B2F', weight: 'bold' },
            { type: 'text', text: quote, size: 'md', color: '#3A2E1F', wrap: true, margin: 'sm', lineSpacing: '6px' }
          ]
        }
      ]
    },
    footer: {
      type: 'box', layout: 'horizontal', contents: [
        { type: 'button', style: 'link', height: 'sm', action: { type: 'uri', label: '星座完整運勢', uri: env.ASTRO_APP_URL || 'https://kftseng2oo1.github.io/astro/' } }
      ]
    }
  };
}

export function setupFlex(env, title, body) {
  return {
    type: 'flex',
    altText: title,
    contents: largePrint({
      type: 'bubble',
      body: {
        type: 'box', layout: 'vertical', spacing: 'md', paddingAll: '20px', contents: [
          { type: 'text', text: title, weight: 'bold', size: 'lg', wrap: true },
          { type: 'text', text: body, size: 'sm', color: '#555555', wrap: true }
        ]
      },
      footer: {
        type: 'box', layout: 'vertical', contents: [
          { type: 'button', style: 'primary', color: '#8E6B2F', action: { type: 'uri', label: '輸入生辰', uri: liffUrl(env) } }
        ]
      }
    })
  };
}

export function confirmDelete() {
  return {
    type: 'template',
    altText: '確定要刪除你的生辰資料嗎？',
    template: {
      type: 'confirm',
      text: '確定要刪除你的生辰與命盤資料嗎？刪除後無法復原。',
      actions: [
        { type: 'postback', label: '確定刪除', data: 'action=delete_yes', displayText: '確定刪除' },
        { type: 'postback', label: '取消', data: 'action=delete_no', displayText: '取消' }
      ]
    }
  };
}

/* ---------- 易經卜卦 ---------- */
const ICHING_CATS = [['career', '事業'], ['love', '愛情'], ['wealth', '財運'], ['health', '健康'], ['marriage', '婚姻'], ['investment', '投資'], ['property', '購屋'], ['lawsuit', '官司']];
/* 選類別；n 有值代表使用者已先打了三個數字 */
export function ichingCatQuick(n) {
  return ICHING_CATS.map(([k, name]) => qr(name, 'action=iching_cat&cat=' + k + (n ? '&n=' + n : ''), '問' + name));
}

const TONE = { good: '#B03A2E', neutral: '#8E6B2F', bad: '#4A5568' };
/* 卦象圖：由上往下畫六爻，陽爻一長條、陰爻中間斷開，動爻用紅色並標「動」 */
function hexGraphic(lines, moving) {
  const rows = [];
  for (let i = 5; i >= 0; i--) {
    const color = i === moving - 1 ? '#C0392B' : '#3A2E1F';
    const bar = () => ({ type: 'box', layout: 'vertical', contents: [], backgroundColor: color, height: '11px', flex: 1, cornerRadius: '2px' });
    rows.push({
      type: 'box', layout: 'horizontal', alignItems: 'center', spacing: 'sm', contents: [
        { type: 'box', layout: 'horizontal', width: '84px', contents: lines[i] ? [bar()] : [bar(), { type: 'box', layout: 'vertical', contents: [], width: '14px', flex: 0 }, bar()] },
        { type: 'text', text: '動', size: 'xxs', color: i === moving - 1 ? '#C0392B' : '#FFFFFF00', weight: 'bold', flex: 0 }
      ]
    });
  }
  return { type: 'box', layout: 'vertical', spacing: 'sm', flex: 0, justifyContent: 'center', contents: rows };
}

export function ichingFlex(r, cards) {
  const how = cards ? '抽牌 ' + cards.map(c => c.label).join('　') : '數字 ' + r.digits.join('・');
  const color = TONE[r.tone];
  return {
    type: 'flex',
    altText: '易經卜卦・' + r.catName + '：' + r.name + ' ' + r.yao.name + '（' + r.judge + '）',
    contents: largePrint({
      type: 'bubble',
      header: {
        type: 'box', layout: 'vertical', backgroundColor: '#23304A', paddingAll: '16px', contents: [
          { type: 'text', text: '易經卜卦・問' + r.catName, size: 'xxs', color: '#E9D9B4', weight: 'bold' },
          { type: 'text', text: how, size: 'xs', color: '#FFFFFF', margin: 'sm', wrap: true }
        ]
      },
      body: {
        type: 'box', layout: 'vertical', spacing: 'md', paddingAll: '16px', contents: [
          {
            type: 'box', layout: 'horizontal', spacing: 'xl', contents: [
              hexGraphic(r.lines, r.moving),
              {
                type: 'box', layout: 'vertical', spacing: 'xs', justifyContent: 'center', contents: [
                  { type: 'text', text: r.name, size: 'xl', weight: 'bold', color: '#3A2E1F', wrap: true },
                  { type: 'text', text: '第 ' + r.id + ' 卦・' + r.yao.name + '動', size: 'xs', color: '#8C7B5E' },
                  { type: 'text', text: '上' + r.upper.n + r.upper.img + '　下' + r.lower.n + r.lower.img, size: 'xs', color: '#8C7B5E' },
                  { type: 'text', text: r.judge + '・' + r.score + ' 分', size: 'md', weight: 'bold', color, margin: 'sm' }
                ]
              }
            ]
          },
          {
            type: 'box', layout: 'vertical', paddingAll: '12px', backgroundColor: '#FBF6EC', cornerRadius: '10px', margin: 'lg', contents: [
              { type: 'text', text: '爻辭・' + r.yao.name, size: 'xxs', color: '#8E6B2F', weight: 'bold' },
              { type: 'text', text: r.yao.text, size: 'md', color: '#3A2E1F', wrap: true, margin: 'sm', lineSpacing: '6px' }
            ]
          },
          { type: 'text', text: '對「' + r.catName + '」的指引', size: 'xs', color: '#8E6B2F', weight: 'bold', margin: 'lg' },
          { type: 'text', text: r.guide, size: 'md', color: '#333333', wrap: true, lineSpacing: '6px' },
          { type: 'separator', margin: 'lg' },
          row('變卦', r.changed.name + '（事情後續的走向）'),
          ...(r.yao.keywords.length ? [row('關鍵字', r.yao.keywords.join('、'))] : []),
          { type: 'text', text: '同一件事不宜短時間內反覆占卜。結果僅供參考，不構成醫療、投資或法律建議。', size: 'xxs', color: '#AAAAAA', wrap: true, margin: 'lg' }
        ]
      },
      footer: {
        type: 'box', layout: 'horizontal', spacing: 'sm', contents: [
          { type: 'button', style: 'secondary', height: 'sm', action: { type: 'postback', label: '再問一件事', data: 'action=iching', displayText: '易經卜卦' } },
          { type: 'button', style: 'link', height: 'sm', action: { type: 'postback', label: '今日運勢', data: 'action=today', displayText: '今日運勢' } }
        ]
      }
    })
  };
}

/* ---------- 我的命盤：人格特質（雷達圖）＋命盤資料 ---------- */
export const radarUrl = (env, dims) => (env.WORKER_URL || 'https://fortune-line.kftseng2oo1.workers.dev') + '/radar/' + dims.join('-') + '.png';

export function personaFlex(env, persona, facts, signText) {
  const bullet = (t, color) => ({ type: 'box', layout: 'baseline', spacing: 'sm', contents: [
    { type: 'text', text: '・', size: 'sm', color, flex: 0 },
    { type: 'text', text: t, size: 'sm', color: '#333333', wrap: true }
  ] });
  const sec = (t, color) => ({ type: 'text', text: t, size: 'sm', weight: 'bold', color: color || '#8E6B2F', margin: 'lg' });
  const personaBubble = {
    type: 'bubble',
    header: {
      type: 'box', layout: 'vertical', backgroundColor: '#FBF6EC', paddingAll: '16px', contents: [
        { type: 'text', text: '紫微人格特質', size: 'xxs', color: '#8E6B2F', weight: 'bold' },
        { type: 'text', text: persona.headline, weight: 'bold', size: 'lg', color: '#7A2E24', wrap: true }
      ]
    },
    hero: { type: 'image', url: radarUrl(env, persona.dims), size: 'full', aspectRatio: '220:228', aspectMode: 'fit', backgroundColor: '#FFFFFF' },
    body: {
      type: 'box', layout: 'vertical', spacing: 'sm', paddingAll: '16px', contents: [
        ...(persona.pattern ? [
          { type: 'text', text: '◆ 格局基調：' + persona.pattern.key + '（' + persona.pattern.name + '）', size: 'md', weight: 'bold', color: '#8E6B2F', wrap: true },
          { type: 'text', text: persona.pattern.t + '。', size: 'md', color: '#333333', wrap: true }
        ] : []),
        sec('✅ 優勢', '#2E7D4F'),
        ...persona.good.map(t => bullet(t, '#2E7D4F')),
        sec('⚠ 盲點', '#B03A2E'),
        ...persona.flaw.map(t => bullet(t, '#B03A2E')),
        { type: 'text', text: '依命宮三方四正、福德與身宮主星推算，僅供參考', size: 'xxs', color: '#AAAAAA', wrap: true, margin: 'lg' }
      ]
    },
    footer: {
      type: 'box', layout: 'horizontal', spacing: 'sm', contents: [
        { type: 'button', style: 'secondary', height: 'sm', action: { type: 'postback', label: '今日運勢', data: 'action=today', displayText: '今日運勢' } },
        { type: 'button', style: 'link', height: 'sm', action: { type: 'uri', label: '完整排盤', uri: env.ZIWEI_APP_URL || 'https://kftseng2oo1.github.io/z1/' } }
      ]
    }
  };
  const factsBubble = {
    type: 'bubble',
    header: {
      type: 'box', layout: 'vertical', backgroundColor: '#FBF6EC', paddingAll: '16px', contents: [
        { type: 'text', text: '紫微斗數', size: 'xxs', color: '#8E6B2F', weight: 'bold' },
        { type: 'text', text: '你的命盤', weight: 'bold', size: 'lg', color: '#3A2E1F' }
      ]
    },
    body: {
      type: 'box', layout: 'vertical', spacing: 'sm', paddingAll: '16px', contents: [
        ...facts.map(([k, v]) => row(k, v)),
        sec('三層人格'),
        ...persona.layers.map(([k, where, v]) => row(k, v + '（' + where + '）')),
        row('後天', persona.later),
        ...(signText ? [{ type: 'separator', margin: 'lg' }, row('西洋星座', signText)] : [])
      ]
    },
    footer: {
      type: 'box', layout: 'horizontal', spacing: 'sm', contents: [
        { type: 'button', style: 'secondary', height: 'sm', action: { type: 'uri', label: '修改生日', uri: liffUrl(env) } },
        { type: 'button', style: 'link', height: 'sm', action: { type: 'uri', label: '八字大師', uri: env.BAZI_APP_URL || 'https://kftseng2oo1.github.io/BaZe/' } }
      ]
    }
  };
  return {
    type: 'flex',
    altText: '你的紫微人格特質：' + persona.headline,
    contents: largePrint({ type: 'carousel', contents: [personaBubble, factsBubble] })
  };
}

/* ---------- 塔羅 ---------- */
const TAROT_BG = '#2A2140', TAROT_GOLD = '#E3C77A';
const tarotAppUrl = env => env.TAROT_APP_URL || 'https://kftseng2oo1.github.io/tarot/';
/* 牌面圖：1910 年 Pam-A 原版（公有領域），放在 GitHub Pages；逆位用預先轉 180° 的圖 */
const tarotImg = (env, c) => (env.TAROT_IMG_BASE || 'https://kftseng2oo1.github.io/fortune-line/tarot-cards/') + String(c.id).padStart(2, '0') + (c.reversed ? 'r' : '') + '.jpg';
function cardImage(env, c, width) {
  return {
    type: 'box', layout: 'vertical', width, flex: 0, spacing: 'xs', contents: [
      { type: 'image', url: tarotImg(env, c), size: 'full', aspectRatio: '3:5', aspectMode: 'cover' },
      { type: 'text', text: c.reversed ? c.name + '（逆）' : c.name, size: 'xxs', color: '#5A4630', align: 'center', wrap: true }
    ]
  };
}
const orient = c => c.reversed ? '逆位' : '正位';

/* 今日運勢第三張：今日塔羅（每人每天固定一張） */
export function tarotBubble(env, c) {
  return {
    type: 'bubble',
    header: {
      type: 'box', layout: 'vertical', backgroundColor: TAROT_BG, paddingAll: '16px', contents: [
        { type: 'text', text: '今日塔羅', size: 'xxs', color: TAROT_GOLD, weight: 'bold' },
        { type: 'text', text: c.name + '・' + orient(c), weight: 'bold', size: 'lg', color: '#FFFFFF' },
        { type: 'text', text: c.en + '・' + c.suit, size: 'xs', color: '#C9BEDF', margin: 'sm', wrap: true }
      ]
    },
    body: {
      type: 'box', layout: 'vertical', spacing: 'md', paddingAll: '16px', contents: [
        {
          type: 'box', layout: 'horizontal', spacing: 'lg', contents: [
            cardImage(env, c, '120px'),
            {
              type: 'box', layout: 'vertical', spacing: 'sm', justifyContent: 'center', contents: [
                { type: 'text', text: '關鍵字', size: 'xxs', color: '#8E6B2F', weight: 'bold' },
                { type: 'text', text: c.kw.join('、'), size: 'sm', color: '#3A2E1F', wrap: true },
                ...(c.el || c.pl ? [{ type: 'text', text: [c.el && '元素 ' + c.el, c.pl && c.pl].filter(Boolean).join('・'), size: 'xs', color: '#8C7B5E', wrap: true, margin: 'sm' }] : [])
              ]
            }
          ]
        },
        { type: 'text', text: c.text, size: 'md', color: '#333333', wrap: true, lineSpacing: '6px', margin: 'lg' },
        { type: 'text', text: '每人每天固定一張，明天再來看新的一張', size: 'xxs', color: '#AAAAAA', wrap: true, margin: 'lg' }
      ]
    },
    footer: {
      type: 'box', layout: 'horizontal', spacing: 'sm', contents: [
        { type: 'button', style: 'secondary', height: 'sm', action: { type: 'postback', label: '塔羅問事', data: 'action=tarot', displayText: '塔羅三張牌' } },
        { type: 'button', style: 'link', height: 'sm', action: { type: 'uri', label: '塔羅 App', uri: tarotAppUrl(env) } }
      ]
    }
  };
}

/* 今日運勢第四張：今日法語（所有人同一句，經文取自古譯原典） */
const DHARMA_BG = '#5A4632', DHARMA_GOLD = '#F0D9A8';
export function dharmaBubble(env, x) {
  return {
    type: 'bubble',
    header: {
      type: 'box', layout: 'vertical', backgroundColor: DHARMA_BG, paddingAll: '16px', contents: [
        { type: 'text', text: '🪔 今日法語', size: 'xxs', color: DHARMA_GOLD, weight: 'bold' },
        { type: 'text', text: '《' + x.s.split('・')[0] + '》' + (x.s.indexOf('・') > 0 ? x.s.slice(x.s.indexOf('・')) : ''), weight: 'bold', size: 'lg', color: '#FFFFFF', wrap: true }
      ]
    },
    body: {
      type: 'box', layout: 'vertical', spacing: 'md', paddingAll: '16px', backgroundColor: '#FBF6EC', contents: [
        { type: 'text', text: x.t, size: 'lg', weight: 'bold', color: '#5A4632', wrap: true, lineSpacing: '8px' },
        { type: 'separator', margin: 'lg', color: '#E8DFCC' },
        { type: 'text', text: x.b, size: 'md', color: '#333333', wrap: true, lineSpacing: '6px', margin: 'lg' },
        {
          type: 'box', layout: 'vertical', spacing: 'xs', margin: 'lg', paddingAll: '12px', backgroundColor: '#F1EADA', cornerRadius: '8px', contents: [
            { type: 'text', text: '今日練習', size: 'xs', color: '#8E6B2F', weight: 'bold' },
            { type: 'text', text: x.p, size: 'sm', color: '#3A2E1F', wrap: true }
          ]
        },
        { type: 'text', text: '經文取自古譯原典，白話為意譯', size: 'xxs', color: '#AAAAAA', wrap: true, margin: 'lg' }
      ]
    },
    footer: {
      type: 'box', layout: 'horizontal', spacing: 'sm', contents: [
        { type: 'button', style: 'secondary', height: 'sm', action: { type: 'postback', label: '問阿拉燈', data: 'action=lamp', displayText: '請教阿拉燈' } },
        { type: 'button', style: 'link', height: 'sm', action: { type: 'uri', label: '阿拉燈 App', uri: lampAppUrl(env) } }
      ]
    }
  };
}

/* 問事占卜：選易經或塔羅 */
export function divineQuick() {
  return [qr('☯ 易經卜卦', 'action=iching', '易經卜卦'), qr('🔮 塔羅三張牌', 'action=tarot', '塔羅三張牌'), qr('🪔 請教阿拉燈', 'action=lamp', '請教阿拉燈')];
}

/* 阿拉燈：對話中的快速回覆；想問其他上師（禪宗、淨土、聖嚴法師…）就開 App */
export const lampAppUrl = env => env.BUDDHA_APP_URL || 'https://kftseng2oo1.github.io/buddha/';
export function lampQuick(env) {
  return [qr('結束對話', 'action=lamp_end'), qrUri('📱 問其他上師', lampAppUrl(env)), qr('今日運勢', 'action=today')];
}
export function tarotCatQuick(cats) {
  return Object.keys(cats).map(k => qr(cats[k], 'action=tarot_cat&cat=' + k, '問' + cats[k]));
}

/* 聖三角結果：三張牌並排，再逐張說明 */
export function trinityFlex(env, r) {
  /* 每張牌：深色牌位標籤＋牌名、牌位導讀、牌義 */
  const labeled = c => {
    return { type: 'box', layout: 'vertical', margin: 'lg', contents: [
      { type: 'box', layout: 'horizontal', spacing: 'sm', alignItems: 'center', contents: [
        { type: 'box', layout: 'vertical', backgroundColor: TAROT_BG, cornerRadius: '6px', paddingStart: '8px', paddingEnd: '8px', paddingTop: '2px', paddingBottom: '2px', flex: 0, contents: [
          { type: 'text', text: c.pos, size: 'sm', weight: 'bold', color: TAROT_GOLD }
        ] },
        { type: 'text', text: c.art + ' ' + c.name + '・' + orient(c), size: 'sm', weight: 'bold', color: '#3A2E1F', wrap: true }
      ] },
      { type: 'text', text: c.hint, size: 'xs', color: '#8E6B2F', wrap: true, margin: 'sm' },
      { type: 'text', text: c.text, size: 'sm', color: '#333333', wrap: true, lineSpacing: '4px', margin: 'xs' }
    ] };
  };
  return {
    type: 'flex',
    altText: '塔羅聖三角・' + r.catName + '：' + r.cards.map(c => c.name + (c.reversed ? '（逆）' : '')).join('／'),
    contents: largePrint({
      type: 'bubble',
      header: {
        type: 'box', layout: 'vertical', backgroundColor: TAROT_BG, paddingAll: '16px', contents: [
          { type: 'text', text: '塔羅聖三角・問' + r.catName, size: 'xxs', color: TAROT_GOLD, weight: 'bold' },
          { type: 'text', text: '過去・現在・未來', size: 'md', color: '#FFFFFF', weight: 'bold', margin: 'sm' }
        ]
      },
      body: {
        type: 'box', layout: 'vertical', paddingAll: '16px', contents: [
          { type: 'box', layout: 'horizontal', spacing: 'sm', justifyContent: 'center', contents: r.cards.map(c => cardImage(env, c, '88px')) },
          ...r.cards.map(labeled),
          { type: 'separator', margin: 'xl' },
          { type: 'text', text: '整體提示', size: 'xs', color: '#8E6B2F', weight: 'bold', margin: 'lg' },
          ...r.summary.map(t => ({ type: 'text', text: t, size: 'sm', color: '#333333', wrap: true, margin: 'sm' })),
          { type: 'text', text: '同一件事不宜短時間內反覆抽牌。結果僅供參考，不構成醫療、投資或法律建議。', size: 'xxs', color: '#AAAAAA', wrap: true, margin: 'lg' }
        ]
      },
      footer: {
        type: 'box', layout: 'horizontal', spacing: 'sm', contents: [
          { type: 'button', style: 'secondary', height: 'sm', action: { type: 'postback', label: '再問一件事', data: 'action=divine', displayText: '問事占卜' } },
          { type: 'button', style: 'link', height: 'sm', action: { type: 'uri', label: '完整牌陣', uri: tarotAppUrl(env) } }
        ]
      }
    })
  };
}
