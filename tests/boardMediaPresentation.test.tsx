import assert from 'node:assert/strict';
import React from 'react';
import TestRenderer from 'react-test-renderer';
import type { Note } from '../types';
import { BoardNoteObject } from '../components/note/BoardNoteObject';
import { boardNoteVisibleForMediaSetting } from '../components/board/BoardNoteLayer';

const note = (overrides: Partial<Note> = {}): Note => ({
  id: 'note',
  createdAt: 1,
  coords: { lat: 0, lng: 0 },
  text: '# 标题\n\n正文',
  emoji: '',
  fontSize: 3,
  images: ['data:image/png;base64,AA=='],
  tags: [],
  variant: 'standard',
  isFavorite: false,
  color: '#fff',
  boardX: 0,
  boardY: 0,
  ...overrides
});

function render(showMedia = true, overrides: Partial<Note> = {}) {
  return TestRenderer.create(
    <BoardNoteObject
      note={note(overrides)}
      selected={false}
      contentWidth={208}
      showMedia={showMedia}
    />
  ).root;
}

const backgroundImages = render().findAllByType('img');
assert.equal(backgroundImages.length, 1);
assert.match(String(backgroundImages[0].props.className), /opacity-35/);

for (const boardPresentation of ['summary', 'detail'] as const) {
  const images = render(true, {boardPresentation}).findAllByType('img');
  assert.equal(images.length, 1);
  assert.match(images[0].props.className, /opacity-35/);
}
assert.equal(boardNoteVisibleForMediaSetting(note({ boardPresentation:'media' }), false), false);
assert.equal(render(false).findAllByType('img').length, 0);
assert.equal(boardNoteVisibleForMediaSetting(note({ text: '' }), false), false);
assert.equal(boardNoteVisibleForMediaSetting(note(), false), true);

console.log('PASS: Board media uses paper backgrounds and independent media visibility');
