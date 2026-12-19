// Side-panel section for graphics settings (quality, time of day). Rendered inside the main panel.
import { setQuality, useGfx, type Quality, type TimeOfDay } from '../gfx/store';

const QUALITY: [Quality, string, string][] = [
  ['auto', 'Auto', 'Adapts to keep the view smooth on this device'],
  ['high', 'High', 'Full resolution, sharpest shadows, ambient occlusion'],
  ['medium', 'Medium', 'Lighter shadows and effects'],
  ['low', 'Low', 'Fastest: no post-processing'],
];
const TIME: [TimeOfDay, string][] = [['day', 'Day'], ['evening', 'Evening'], ['night', 'Night']];

export function GraphicsPanel() {
  const quality = useGfx((s) => s.quality);
  const tier = useGfx((s) => s.tier);
  const time = useGfx((s) => s.time);
  const set = useGfx((s) => s.set);
  return (
    <section>
      <h4>Graphics</h4>
      <div className="seg small">
        {QUALITY.map(([q, label, hint]) => (
          <button key={q} className={quality === q ? 'on' : ''} title={hint} onClick={() => setQuality(q)}>{label}</button>
        ))}
      </div>
      {quality === 'auto' && <div className="gfx-note">Running at {tier} quality.</div>}
      <div className="gfx-label">Time of day</div>
      <div className="seg small">
        {TIME.map(([t, label]) => (
          <button key={t} className={time === t ? 'on' : ''} onClick={() => set({ time: t })}>{label}</button>
        ))}
      </div>
    </section>
  );
}
