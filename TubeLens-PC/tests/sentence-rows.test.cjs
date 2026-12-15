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
