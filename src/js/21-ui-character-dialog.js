/* Story dialogue: a large portrait, a nameplate, and a parchment box that types its text. */

let dialogue = null;

function dialogueOpen() {
  return !!dialogue;
}

// Play lines in order. A click finishes the line, then moves on. Escape ends the conversation.
async function showDialogue(lines, { autoAdvanceMs = developerAutoPlay ? 900 : 0 } = {}) {
  if (simulating || dialogue || !lines.length) return;
  const host = document.getElementById('dialogue');
  dialogue = { next: null, done: false };
  host.hidden = false;
  document.body.classList.add('dialogue-open');
  try {
    for (const line of lines) {
      if (dialogue.done) break;
      await speakLine(host, line, autoAdvanceMs);
    }
  } finally {
    host.hidden = true;
    host.replaceChildren();
    document.body.classList.remove('dialogue-open');
    dialogue = null;
  }
}

// Kings speak from the right, allies from the left.
async function speakLine(host, { speaker, text }, autoAdvanceMs) {
  const right = speaker.team === 'red', role = speaker.isKing ? 'Instructor King' : speaker.isVip ? 'VIP' : stat(speaker.type)?.label || '';
  host.innerHTML = '<div class="dlg ' + (right ? 'dlg-right' : 'dlg-left') + '"><div class="dlg-bust">' + portraitHtml(speaker, 1, 'big') + '</div>'
    + '<div class="dlg-box"><div class="dlg-name"><b>' + escapeHtml(speaker.name) + '</b><small>' + escapeHtml(role) + '</small></div>'
    + '<p class="dlg-text"><span class="dlg-shown"></span><span class="dlg-rest">' + escapeHtml(text) + '</span></p><i class="dlg-next" aria-hidden="true"></i></div></div>';
  const face = host.querySelector('.portrait'), shown = host.querySelector('.dlg-shown'), rest = host.querySelector('.dlg-rest'), box = host.querySelector('.dlg-box');
  const letters = [...text];
  let count = 0, waiting = false, resolveLine;
  const finished = new Promise(resolve => { resolveLine = resolve; });
  const setFace = frame => { if (speaker.isKing) face.style.setProperty('--px', -portraitFrame(speaker, frame).x + 'px'); };
  const type = to => {
    count = Math.min(letters.length, to);
    shown.textContent = letters.slice(0, count).join('');
    rest.textContent = letters.slice(count).join('');
    if (count < letters.length) return setFace(count % 6 < 3 ? 2 : 0);
    setFace(0);
    waiting = true;
    box.classList.add('ready');
  };
  let ticks = 0;
  const timer = setInterval(() => {
    ticks++;
    if (!waiting) type(count + 1);
    else setFace(ticks % 110 > 104 ? 1 : 0);
  }, 26);
  dialogue.next = () => waiting ? resolveLine() : type(letters.length);
  if (prefersReducedMotion()) type(letters.length);
  const auto = autoAdvanceMs ? setTimeout(resolveLine, letters.length * 26 + autoAdvanceMs) : null;
  await finished;
  clearInterval(timer);
  clearTimeout(auto);
}

function advanceDialogue(skipAll = false) {
  if (!dialogue) return false;
  if (skipAll) dialogue.done = true;
  dialogue.next?.();
  // Skipping while text is still typing needs a second push to leave the line.
  if (skipAll) dialogue?.next?.();
  return true;
}
