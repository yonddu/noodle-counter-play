const messages = {
  ko: {
    title: '면발 한 올', purpose: '손님 그릇에 면 한 가닥만 담아도 성공', game: '면발 한 올 게임',
    scene: '국수 조리대와 그릇을 든 손님들', score: '서빙 점수', success: '성공한 손님',
    stock: '큰 그릇 {stock}가닥 · 잃은 면 {lost}가닥', controls: '조작법', mouse: '마우스', move: '손 이동',
    left: '좌클릭', hold: '집기·놓기', restart: '다시 시작', pressure: '쥐는 힘',
    language: '언어', choose: '게임 언어를 선택하세요', loading: '게임 준비 중',
    finished: '서빙을 마쳤어요', empty: '큰 그릇에 면이 없어요', summary: '{served}명 중 {success}명의 그릇에 면을 담았어요',
    look: '젓가락을 면에 가까이 대세요', pick: '왼클릭을 눌러 면을 집으세요',
    supported: '{count}가닥 걸림 · 왼클릭으로 집기',
    falling: '면이 미끄러지는 중 · {count}가닥 남음', tight: '{count}가닥 · 오래 쥐면 끊어져요',
    dropHere: '{count}가닥 · 여기서 왼클릭을 놓아 담기', carry: '{count}가닥 · 왼클릭을 누른 채 그릇으로 이동',
    served: '서빙 성공', guestSpill: '손님에게 면이 붙었어요', missed: '빈 그릇이 지나갔어요',
    snapped: '너무 오래 쥐어서 면이 끊어졌어요', slipped: '면발이 젓가락에서 미끄러졌어요',
    webgl: 'WebGL 2를 사용할 수 있는 브라우저에서 열어 주세요.',
  },
  en: {
    title: 'A Strand of Noodles', purpose: 'Land one strand in a bowl to serve a guest', game: 'A Strand of Noodles game',
    scene: 'Noodle counter and guests carrying bowls', score: 'Serving score', success: 'Guests served',
    stock: 'Main bowl: {stock} · Dropped: {lost}', controls: 'Controls', mouse: 'Mouse', move: 'Move hand',
    left: 'Left click', hold: 'Pick up / drop', restart: 'Restart', pressure: 'Grip',
    language: 'Language', choose: 'Choose your language', loading: 'Loading game',
    finished: 'Service is over', empty: 'The main bowl is empty', summary: 'You served {success} of {served} guests',
    look: 'Move the chopsticks toward the noodles', pick: 'Hold left click to pick up noodles',
    supported: '{count} on the lower chopstick · Left click to grip',
    falling: 'Noodles are slipping · {count} left', tight: '{count} held · A long squeeze can snap them',
    dropHere: '{count} held · Release here to serve', carry: '{count} held · Keep holding as you move to a bowl',
    served: 'Guest served', guestSpill: 'Noodles stuck to a guest', missed: 'An empty bowl passed by',
    snapped: 'You squeezed for too long and the noodles snapped', slipped: 'The noodles slipped off the chopsticks',
    webgl: 'Open the game in a browser that supports WebGL 2.',
  },
  ja: {
    title: '麺ひとすじ', purpose: 'お客さんの器に麺が1本入れば成功', game: '麺ひとすじゲーム',
    scene: '麺の調理台と器を持ったお客さん', score: '配膳スコア', success: '配膳できた人数',
    stock: '大鉢に{stock}本 · 落とした麺 {lost}本', controls: '操作方法', mouse: 'マウス', move: '手を動かす',
    left: '左クリック', hold: 'つかむ・離す', restart: 'やり直す', pressure: 'つかむ強さ',
    language: '言語', choose: 'ゲームの言語を選んでください', loading: '読み込み中',
    finished: '配膳が終わりました', empty: '大鉢の麺がなくなりました', summary: '{served}人中{success}人に麺を盛り付けました',
    look: '箸を麺に近づけてください', pick: '左クリックを押したまま麺をつかむ',
    supported: '下の箸に{count}本 · 左クリックでつかむ',
    falling: '麺が滑っています · 残り{count}本', tight: '{count}本 · 長くつかむと麺が切れます',
    dropHere: '{count}本 · ここで左クリックを離す', carry: '{count}本 · 左クリックを押したまま器へ',
    served: '配膳成功', guestSpill: 'お客さんに麺がくっつきました', missed: '空の器が通り過ぎました',
    snapped: '長くつかみすぎて麺が切れました', slipped: '麺が箸から滑り落ちました',
    webgl: 'WebGL 2に対応したブラウザーで開いてください。',
  },
};

const preference = 'noodle-counter-language';

export function savedLanguage() {
  try {
    const language = localStorage.getItem(preference);
    return Object.hasOwn(messages, language) ? language : null;
  } catch {
    return null;
  }
}

export function saveLanguage(language) {
  try { localStorage.setItem(preference, language); } catch { /* the choice still applies to this game */ }
}

export function translate(language, key, values = {}) {
  return (messages[language ?? 'ko'][key] ?? key).replace(/\{(\w+)\}/g, (_, name) => values[name] ?? '');
}
