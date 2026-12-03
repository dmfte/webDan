// Pure: settings -> ordered segment list, and state lookup. No DOM, no audio.

export function leadInFromDuration(durationSec, { minSec = 3, roundTo = 0.5 } = {}) {
  if (!Number.isFinite(durationSec) || durationSec <= 0) return minSec;
  // Small tolerance so 5.02s of MP3 decoder padding doesn't become 5.5s.
  const rounded = Math.ceil((durationSec - 0.05) / roundTo) * roundTo;
  return Math.max(minSec, rounded);
}

export function buildTimeline({ workSec, restSec, rounds, leadInSec }) {
  const segs = [];
  let t = 0;
  segs.push({ phase: 'lead-in', round: 0, start: 0, end: leadInSec, cueAtStart: 'start' });
  t = leadInSec;
  for (let r = 1; r <= rounds; r++) {
    const last = r === rounds;
    const work = { phase: 'work', round: r, start: t, end: t + workSec };
    t += workSec;
    if (last) {
      work.cueAtEnd = 'finish';
      segs.push(work);
      break;
    }
    if (restSec > 0) {
      work.cueAtEnd = 'work-end';
      segs.push(work);
      segs.push({ phase: 'rest', round: r, start: t, end: t + restSec, cueAtEnd: 'rest-end' });
      t += restSec;
    } else {
      // D5: rest = 0 -> only rest-end marks the boundary.
      work.cueAtEnd = 'rest-end';
      segs.push(work);
    }
  }
  return segs;
}

export function totalDuration(timeline) {
  return timeline.length ? timeline[timeline.length - 1].end : 0;
}

// Flat list of { key, at } audio cues. preStopSec > 0 adds a warning that
// ends exactly when the session ends.
export function cuesOf(timeline, { preStopSec = 0 } = {}) {
  const cues = [];
  for (const s of timeline) {
    if (s.cueAtStart) cues.push({ key: s.cueAtStart, at: s.start });
    if (s.cueAtEnd) cues.push({ key: s.cueAtEnd, at: s.end });
  }
  const lastWork = [...timeline].reverse().find((s) => s.phase === 'work');
  if (preStopSec > 0 && lastWork) {
    const at = Math.max(lastWork.start, lastWork.end - preStopSec);
    cues.push({ key: 'pre-stop', at });
  }
  return cues.sort((a, b) => a.at - b.at);
}

export function stateAt(timeline, elapsedSec) {
  const total = totalDuration(timeline);
  if (elapsedSec >= total) {
    const last = timeline[timeline.length - 1];
    return {
      phase: 'done', round: last ? last.round : 0, remainingInPhase: 0,
      phaseDuration: 0, totalRemaining: 0, done: true, index: timeline.length,
    };
  }
  const t = Math.max(0, elapsedSec);
  let i = 0;
  while (i < timeline.length - 1 && t >= timeline[i].end) i++;
  const s = timeline[i];
  return {
    phase: s.phase,
    round: s.round,
    remainingInPhase: s.end - t,
    phaseDuration: s.end - s.start,
    totalRemaining: total - t,
    done: false,
    index: i,
  };
}

// Session length excluding the lead-in (what the summary line shows).
export function sessionSeconds({ workSec, restSec, rounds }) {
  return workSec * rounds + restSec * Math.max(0, rounds - 1);
}
