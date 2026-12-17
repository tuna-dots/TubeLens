// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {sentenceRows,translatedCue}=require('../extension/track.js');
const group=(texts,lang='en')=>sentenceRows(texts.map((value,start)=>({value,start,end:start+1})),lang);
test('a cue can end a previous sentence and open a new one',()=>{
  const rows=group(['Dr. Bell paid','3.5 euros. The coffee','was hot.']);
  const [first,second]=rows[1].parts.map(part=>part.unit);
  assert.equal(first.value,'Dr. Bell paid 3.5 euros.');
  assert.equal(second.value,'The coffee was hot.');
  assert.equal(first,rows[0].parts[0].unit);
  assert.equal(second,rows[2].parts[0].unit);
  const lookup=new Map([[first.value,'벨 박사가 3.5유로를 냈다.'],[second.value,'커피가 아주 뜨거웠다.']]);
  const parts=rows.map(row=>translatedCue(row,key=>lookup.get(key),'ko'));
  assert.equal(parts.join(' '),[...lookup.values()].join(' '));
});
test('separate speakers, music and long silences stay separate',()=>{
  const rows=group(['word','- Wait','[Music]','Hello','>> Stop.']);
  assert.equal(new Set(rows.map(row=>row.parts[0].unit)).size,5);
  const [a,b]=sentenceRows([{start:1,end:2,value:'A'},{start:3,end:4,value:'B'}],'en');
  assert.notEqual(a.parts[0].unit,b.parts[0].unit);
  assert.equal(group(['街へ','行く。次は','駅。'],'ja')[1].parts[1].unit.value,'次は駅。');
});
test('short output can hold across slots without pausing for another translation',()=>{
  const rows=group(['It','is','fine.']);
  for(const row of rows)assert.equal(translatedCue(row,()=> '괜찮아.','ko'),'괜찮아.');
  assert.equal(translatedCue(rows[0],()=>undefined,'ko'),undefined);
});

const units = rows => [...new Set(rows.flatMap(row=>row.parts.map(part=>part.unit)))].map(unit=>unit.value);

test('creator timing survives missing punctuation, in every script and unknown languages',()=>{
  const tracks = {
    en:['look over there','we made it','this looks great'],
    ko:['드디어 왔어','너무 좋아','다들 어디 갔지'],
    ja:['すごい','本当に来たね','次はどうする'],
    'zh-Hans':['好漂亮','真的来了','下一站在哪里'],
    'zh-Hant':['太好了','我們到了','大家在哪裡'],
    es:['ya llegamos','todo está bien'], pt:['já chegamos','olha só'],
    fr:['on arrive','tout va bien'], de:['wir sind da','alles klar'],
    it:['siamo qui','andiamo via'], tr:['geldik','her şey yolunda'],
    ru:['мы на месте','всё хорошо'], ar:['لقد وصلنا','انظر هنا'],
    hi:['हम आ गए','यह अच्छा है'], vi:['đến rồi','nhìn kìa'],
    id:['sudah sampai','lihat ini'], th:['ถึงแล้ว','สวยมาก'],
    he:['הגענו','נהדר'], und:['one','two','three'],
  };
  for(const [lang,lines] of Object.entries(tracks)) assert.deepEqual(units(group(lines,lang)),lines,lang);
});

test('join clear continuations only within a short, uninterrupted turn',()=>{
  for(const [lang,a,b,result] of [
    ['en-US','We stayed','because it rained','We stayed because it rained'],
    ['fr','le récit','qui me plaît','le récit qui me plaît'],
    ['ja','本を','買いました','本を買いました'],
    ['zh-Hans','他的','朋友','他的朋友'],
    ['ko','책을','샀어요','책을 샀어요'],
    ['ar','نعم،','سأعود','نعم، سأعود'],
    ['hi','हम रुके','क्योंकि बारिश हुई','हम रुके क्योंकि बारिश हुई'],
    ['th','เรารอ','เพราะว่าฝนตก','เรารอเพราะว่าฝนตก'],
    ['und','Alpha,','beta','Alpha, beta']
  ]) assert.deepEqual(units(group([a,b],lang)),[result],lang);
  const cues=['Hello,','— Anna','Next,','太郎：はい','And,','「またね」'];
  assert.deepEqual(units(group(cues)),cues);
  for (const [start,end] of [[1.6,3],[0.8,2],[1,12]]) {
    const pair=sentenceRows([{value:'First,',start:0,end:1},{value:'second',start,end}],'en');
    assert.deepEqual(units(pair),['First,','second']);
  }
  const run=['a,','b,','c,','d,','e,','f'];
  assert.deepEqual(units(group(run)),['a, b, c,','d, e, f']);
  assert.deepEqual(units(sentenceRows(run.map((value,start)=>({value,start,end:start+1})),'en',true)),[run.join(' ')]);
});

test('non-Latin full stops and closing quotes stay with the correct sentence',()=>{
  for(const [lang,first,second] of [
    ['hi','ठीक है।','चलिए।'],['ar','حقًا؟','نعم!'],['ja','「行こう！」','次へ。'],
    ['es','¿Qué?','¡Sí!'],['en','No...','Wait!'],['ru','«Да!»','Нет.']
  ]) assert.deepEqual(units(group([first+' '+second],lang)),[first,second],lang);
});
