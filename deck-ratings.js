const ratingLabels = ['Again', 'Shaky', 'Got it'];

export function createDeckRatings(saveRating) {
  const bar = document.querySelector('.rating-bar');
  const buttons = [...bar.querySelectorAll('button')];
  const feedback = bar.querySelector('.rating-feedback');
  const summary = document.querySelector('.deck-summary');
  const progress = summary.querySelector('.deck-progress');
  const breakdown = summary.querySelector('.deck-breakdown');
  let deckGeneration = 0;
  let deckRatings = new Map();
  let deckSize = 0;
  let slot;
  let revealed = false;
  let topicLabel;

  function renderRating() {
    bar.hidden = !revealed;
    const rated = deckRatings.get(slot);
    for (const [rating, button] of buttons.entries()) {
      button.disabled = !!rated;
      button.setAttribute('aria-pressed', String(rated?.rating === rating));
    }
    feedback.textContent = rated?.feedback ?? '';
  }

  function renderProgress() {
    const counts = [0, 0, 0];
    for (const { rating } of deckRatings.values()) counts[rating]++;
    summary.hidden = deckSize === 0;
    progress.textContent = `${deckRatings.size} / ${deckSize} rated`;
    breakdown.textContent = `Got it ${counts[2]} · Shaky ${counts[1]} · Again ${counts[0]}`;
  }

  for (const [rating, button] of buttons.entries()) {
    button.addEventListener('click', async () => {
      if (!revealed || deckRatings.has(slot)) return;
      const generation = deckGeneration;
      const label = ratingLabels[rating];
      const rated = { rating, feedback: `Rated: ${label} · saving…` };
      deckRatings.set(slot, rated);
      renderRating();
      renderProgress();

      const result = await saveRating(topicLabel, rating);
      if (generation !== deckGeneration) return;
      rated.feedback = result.saved ? 'Saved to dashboard'
        : result.reason === 'guest' ? `Rated: ${label} (sign in to save to your dashboard)`
        : result.reason === 'no-profile' ? 'Rated locally — a saved profile is required to save to dashboard'
        : 'Rated locally — could not save to dashboard';
      renderRating();
    });
  }

  return {
    start(size) {
      deckGeneration++;
      deckRatings = new Map();
      deckSize = size;
      revealed = false;
      renderRating();
      renderProgress();
    },
    show(index, answerVisible, label) {
      slot = index;
      revealed = answerVisible;
      topicLabel = label;
      renderRating();
    },
  };
}
