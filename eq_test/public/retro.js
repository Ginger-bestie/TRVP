const motionButton = document.getElementById('motion-toggle');
const ticker = document.querySelector('.ticker marquee');
const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
let motionPaused = motionPreference.matches;
function applyMotion() {
  document.body.classList.toggle('motion-off', motionPaused);
  motionButton.setAttribute('aria-pressed', String(motionPaused));
  motionButton.textContent = motionPaused ? '▶ Пуск' : 'Ⅱ Пауза';
  motionButton.title = motionPaused ? 'Включить бегущую строку и мигание' : 'Остановить бегущую строку и мигание';
  if (motionPaused) ticker.stop?.();
  else ticker.start?.();
}
motionButton.addEventListener('click', () => { motionPaused = !motionPaused; applyMotion(); });
motionPreference.addEventListener('change', event => { motionPaused = event.matches; applyMotion(); });
applyMotion();
