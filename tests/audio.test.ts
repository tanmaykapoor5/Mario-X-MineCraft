import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SONGS, noteFrequency, parseTrack } from '../src/game/audio.ts';

test('note names map to the right pitches', () => {
  assert.ok(Math.abs(noteFrequency('A4') - 440) < 1e-9);
  assert.ok(Math.abs(noteFrequency('A5') - 880) < 1e-9);
  assert.ok(Math.abs(noteFrequency('C4') - 261.6256) < 1e-3);
  assert.ok(Math.abs(noteFrequency('A#4') - 466.1638) < 1e-3);
  assert.throws(() => noteFrequency('H2'));
});

test('held notes are counted and rests are empty', () => {
  const steps = parseTrack('C4 - - . E4 .');
  assert.equal(steps.length, 6);
  assert.equal(steps[0]!.length, 3);
  assert.equal(steps[1], null);
  assert.equal(steps[3], null);
  assert.equal(steps[4]!.length, 1);
});

test('every tune is whole bars long, with melody and bass the same length', () => {
  for (const [name, song] of Object.entries(SONGS)) {
    const lead = parseTrack(song.lead);
    const bass = parseTrack(song.bass);
    assert.equal(lead.length % 16, 0, `${name}: melody is whole bars`);
    assert.equal(lead.length, bass.length, `${name}: melody and bass match`);
    assert.equal(song.drums.length, 16, `${name}: one bar of drums`);
    assert.ok(/^[ksh.]+$/.test(song.drums), `${name}: drum letters`);
    assert.ok(song.bpm >= 60 && song.bpm <= 200);
    assert.ok(lead.some((s) => s !== null) && bass.some((s) => s !== null));
  }
});
