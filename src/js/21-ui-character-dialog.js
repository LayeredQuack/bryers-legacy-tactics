/* Reusable character dialogue: one speaker, a portrait, and a line of text. */
const characterDialog = document.getElementById('characterDialog');

// Share the existing atlas with the battlefield. The glyph is a fallback for missing art.
function paintCharacterPortrait(canvas, speaker) {
  const context = canvas.getContext('2d');
  if (!context) return;
  const size = canvas.width;
  context.clearRect(0, 0, size, size);
  context.imageSmoothingEnabled = false;
  const frame = unitIdleFrames(speaker)?.[0];
  if (drawBoardFrame(frame, 0, 0, size, size, 0, context)) return;
  context.fillStyle = '#fff3d5';
  context.font = `${Math.floor(size * .60)}px Georgia, serif`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(speaker.isKing ? '♛' : icon(speaker) || '?', size / 2, size / 2);
}

// Resolve on Continue, Escape, or an optional Auto Play timeout. Text is never parsed as HTML.
function showCharacterDialog(speaker, text, { label = 'Character Dialogue', autoAdvanceMs = 0 } = {}) {
  if (characterDialog.open || typeof characterDialog.showModal !== 'function') return Promise.resolve();
  document.getElementById('characterDialogLabel').textContent = label;
  document.getElementById('characterDialogSpeaker').textContent = speaker.name;
  document.getElementById('characterDialogLine').textContent = text;
  paintCharacterPortrait(document.getElementById('characterDialogPortrait'), speaker);
  return new Promise(resolve => {
    let timer;
    characterDialog.addEventListener('close', () => { clearTimeout(timer); resolve(); }, { once: true });
    characterDialog.showModal();
    if (autoAdvanceMs > 0) timer = setTimeout(() => characterDialog.close(), autoAdvanceMs);
  });
}
