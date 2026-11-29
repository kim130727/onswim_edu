import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

const result = await build({ entryPoints: [fileURLToPath(new URL('../src/konva_editor/answerReview.ts', import.meta.url))], bundle: true, write: false, format: 'esm' });
const { answerChoicesFromArtifacts, inferAnswerPresentationMode, reviewSettings, normalizedAnswer } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);

test('numbered choice answers use displayed numbers, not slot order', () => {
  const semantic = { answer: { target: { type: 'choice_number' }, choices: [
    { id: 'b', text: '② B' }, { id: 'a', text: '① A' },
  ] } };
  const choices = answerChoicesFromArtifacts(semantic, null, [{ value: '2', ref: 'answer.value' }]);
  assert.deepEqual(choices.map(({label,text,correct}) => ({label,text,correct})), [{label:'①',text:'A',correct:false},{label:'②',text:'B',correct:true}]);
});
test('a known answer ID wins when two choices have identical text', () => {
  const choices = answerChoicesFromArtifacts({answer:{choices:[{id:'a',text:'same'},{id:'b',text:'same'}]}}, null, [{ref:'b',value:'same'}]);
  assert.deepEqual(choices.map((c)=>c.correct), [false,true]);
});
test('legacy marker and value do not become separate choices', () => {
  const choices = answerChoicesFromArtifacts({answer:{choices:[{id:'slot.c.marker',text:'①'},{id:'c1',slot_id:'slot.c.value',label:'①',text:'21'}]}}, null, [{ref:'c1',value:'21'}]);
  assert.equal(choices.length,1);
  assert.equal(choices[0].text,'21');
});
test('OX answers become three independent inputs', () => {
  const settings = reviewSettings(null,[{value:'○, ×, ○'}],[], 'panel_input');
  assert.equal(settings.mode,'ox');
  assert.deepEqual(settings.answers.map((a)=>a.value),['O','X','O']);
});
test('multiple subquestions retain repeated answers and separate groups', () => {
  const settings = reviewSettings({answer:{choice_groups:[{label:'(1)',choices:['A','B']},{label:'(2)',choices:['A','B']}]}},[{value:'B'},{value:'B'}],[], 'choice');
  assert.equal(settings.mode,'grouped_choice');
  assert.deepEqual(settings.groups.map((g)=>g.correct_index),[1,1]);
});
test('decimal punctuation is significant for grading', () => {
  assert.notEqual(normalizedAnswer('1.2'), normalizedAnswer('12'));
  assert.equal(normalizedAnswer('○'), normalizedAnswer('O'));
  assert.equal(normalizedAnswer('×'), normalizedAnswer('x'));
});
test('person selection without choices requests review instead of guessing a name', () => {
  const settings = reviewSettings({answer:{target:{type:'person_selection'},value:1}},[{value:'1'}],[], 'panel_input');
  assert.equal(settings.mode,'choice');
  assert.equal(settings.status,'needs_changes');
  assert.deepEqual(settings.choices,[]);
});

test('blank-slot answers can populate review settings', () => {
  const settings = reviewSettings(null,[{value:'42',ref:'slot.answer'}],[], 'canvas_slots');
  assert.equal(settings.mode,'canvas_slots');
  assert.deepEqual(settings.answers,[{value:'42',ref:'slot.answer'}]);
});

test('answer units survive review hydration', () => {
  const settings = reviewSettings(null, [{value:'12',ref:'slot.length',unit:'cm'}], [], 'canvas_slots');
  assert.deepEqual(settings.answers, [{value:'12',ref:'slot.length',unit:'cm'}]);
});

test('OX problems always use unified panel choice mode instead of canvas_select', () => {
  const shapes = [
    { id: 'slot.choice.option_0', type: 'text', text: '○', interaction: { type: 'choice', role: 'answer', value: '○' } },
    { id: 'slot.choice.option_1', type: 'text', text: '×', interaction: { type: 'choice', role: 'answer', value: '×' } },
  ];
  const semantic = {
    answer: {
      type: 'choice',
      value: '×',
      choices: [
        { id: 'slot.choice.option_0', slot_id: 'slot.choice.option_0', text: '○', value: '○' },
        { id: 'slot.choice.option_1', slot_id: 'slot.choice.option_1', text: '×', value: '×' },
      ],
    },
  };
  assert.equal(inferAnswerPresentationMode(shapes, semantic, null), 'choice');
});
