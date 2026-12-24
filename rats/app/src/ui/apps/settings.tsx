/** Comfort, sound, picture, and looking after the save. */
import type { ComponentChildren } from 'preact';
import { useRef } from 'preact/hooks';
import type { Settings as S } from '../../core/types';
import { forgets } from '../../save/keep';
import { keepCopy } from '../copy';
import { useApp } from '../ctx';
import { Icon } from '../icons';
import { Segmented } from '../parts';
import { Win } from '../win';

function Row({ title, note, children }: { title: string; note?: string; children?: ComponentChildren }) {
  return (
    <div class="setrow">
      <div>
        <b>{title}</b>
        {note && <p>{note}</p>}
      </div>
      {children}
    </div>
  );
}

export function Settings() {
  const app = useApp(),
    state = app.getState(),
    s = state.settings,
    file = useRef<HTMLInputElement>(null);
  const set = <K extends keyof S>(k: K, v: S[K]) => {
    app.getState().settings[k] = v;
    app.bus.emit('changed', { what: 'settings' });
    app.live.bump();
  };
  const slide = (k: 'volume' | 'sensitivity' | 'fov', min: number, max: number, step: number, text: (v: number) => string, label: string) => (
    <span class="slider">
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={s[k]}
        aria-label={label}
        aria-valuetext={text(s[k])}
        style={{ '--p': `${((s[k] - min) / (max - min)) * 100}%` }}
        onInput={e => set(k, +e.currentTarget.value)}
      />
      <output>{text(s[k])}</output>
    </span>
  );
  const flip = (k: 'muted' | 'invertY' | 'reducedMotion' | 'leftHanded' | 'hints' | 'largeText', label: string, inverse = false) => (
    <button class="switch" role="switch" aria-checked={s[k] !== inverse} aria-label={label} onClick={() => set(k, !s[k])}>
      <i />
    </button>
  );
  const load = async () => {
    const f = file.current!.files?.[0];
    file.current!.value = '';
    if (!f) return;
    const text = await f.text();
    app.ask({
      title: 'Replace this home?',
      body: `Everything here will be replaced by ${f.name}. Export first if you want to keep it.`,
      yes: 'Replace',
      danger: true,
      onYes: () => {
        void app.onImport(text).then(why => {
          app.toast(why ?? 'Welcome back. Your save is open.');
          app.live.bump();
        });
      },
    });
  };
  return (
    <Win title="Settings" page="settings">
      <div class="settings">
        <section>
          <h3>Picture</h3>
          <Row title="Quality" note="Auto keeps things smooth on this device.">
            <Segmented
              label="Quality"
              value={s.quality}
              onChange={v => set('quality', v)}
              options={[
                { v: 'auto', text: 'Auto' },
                { v: 'low', text: 'Low' },
                { v: 'medium', text: 'Medium' },
                { v: 'high', text: 'High' },
                { v: 'ultra', text: 'Ultra' },
              ]}
            />
          </Row>
          <Row title="Field of view">{slide('fov', 45, 85, 1, v => `${v}°`, 'Field of view')}</Row>
          <Row title="Reduced motion" note="No camera sway, and calmer transitions.">
            {flip('reducedMotion', 'Reduced motion')}
          </Row>
          <Row title="Larger text">{flip('largeText', 'Larger text')}</Row>
        </section>
        <section>
          <h3>Sound</h3>
          <Row title="Sound">{flip('muted', 'Sound', true)}</Row>
          <Row title="Volume">{slide('volume', 0, 1, 0.05, v => `${Math.round(v * 100)}%`, 'Volume')}</Row>
        </section>
        <section>
          <h3>Controls</h3>
          <Row title="Look speed">{slide('sensitivity', 0.3, 2.5, 0.1, v => `${v.toFixed(1)}×`, 'Look speed')}</Row>
          <Row title="Look upside down" note="Up looks down, like a flight stick.">
            {flip('invertY', 'Look upside down')}
          </Row>
          <Row title="Left handed" note="On a phone, walk with the right thumb.">
            {flip('leftHanded', 'Left handed')}
          </Row>
          <Row title="Tips" note="A line of help the first time you try something.">
            {flip('hints', 'Tips')}
          </Row>
          <Row title="Weights in">
            <Segmented
              label="Weights in"
              value={s.units}
              onChange={v => set('units', v)}
              options={[
                { v: 'metric', text: 'Grams' },
                { v: 'imperial', text: 'Ounces' },
              ]}
            />
          </Row>
        </section>
        <section>
          <h3>Your save</h3>
          <Row
            title="Keep a copy"
            note={
              forgets()
                ? 'The game saves by itself, but Safari deletes that after seven days of browsing without a visit here. A copy stays yours.'
                : 'The game saves by itself in this browser. A copy is safe if the browser is ever cleared.'
            }
          >
            <button class="btn small" onClick={() => void keepCopy(app)}>
              Export
            </button>
          </Row>
          <Row title="Open a copy" note="Carry on from a file you exported, here or on another device.">
            <button class="btn small" onClick={() => file.current!.click()}>
              Import
            </button>
            <input ref={file} type="file" accept="application/json,.json" hidden onChange={() => void load()} />
          </Row>
          <Row title="Start again" note="A new home, with two young sisters just settling in.">
            <button
              class="btn small danger"
              onClick={() =>
                app.ask({
                  title: 'Start again?',
                  body: 'Every rat, record and memory in this home will be gone for good. Export a copy first if you might want them back.',
                  yes: 'Start again',
                  danger: true,
                  onYes: app.onNewGame,
                })
              }
            >
              New game
            </button>
          </Row>
        </section>
        <section>
          <h3>Credits</h3>
          <Row
            title="Harvest Mouse Cam"
            note="Film “Rats des moissons” by the Maison départementale de l’environnement, Sermamagny, 2012, licence CC BY 3.0 FR (creativecommons.org/licenses/by/3.0/fr). Cut shorter, music added."
          />
          <Row
            title="The other channels"
            note="Old public films of the U.S. Public Health Service, the U.S. Army, Yale and Columbia, with records made before 1926."
          />
        </section>
        <p class="quiet mark">
          <Icon name="leaf" size={16} />
          While you are away time passes gently for up to three days, and no rat ever dies while you are gone.
        </p>
      </div>
    </Win>
  );
}
