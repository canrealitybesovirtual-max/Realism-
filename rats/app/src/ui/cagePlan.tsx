/**
 * The cage seen from above, as you stand in front of it: the door side is at the bottom.
 * Tap an item to choose it, drag it to move it, tap an empty spot to put down what you picked from the cupboard.
 */
import { useRef, useState } from 'preact/hooks';
import type { ItemKind, PlacedItem } from '../core/types';
import { BOTTLE_ML, BOWL_G } from '../sim/catalog';
import { CAGE, cageFloor, D, DECK, deckTop, DIVIDER_Z } from '../world/kinds';
import { parts } from '../world/shapes';
import { useApp } from './ctx';
import { Icon } from './icons';
import { ART, KIND_ART, KIND_NAME } from './goods';
import { drawnAt, Meter, useUnit } from './parts';
import { fitInCage, turnInCage, type Spot } from './placing';

const W = 1000,
  H = (W * (CAGE.x1 - CAGE.x0)) / (CAGE.z1 - CAGE.z0),
  K = W / (CAGE.z1 - CAGE.z0);
/** Margin round the cage in plan units: a water bottle hangs outside the bars. */
const PAD = 66;
const sx = (z: number) => (CAGE.z1 - z) * K,
  sy = (x: number) => (x - CAGE.x0) * K;

/** Outline of an item in its own frame, from the same solid parts the world uses. */
function footprint(kind: ItemKind, variant: number): { x: number; z: number; w: number; h: number }[] {
  if (kind === 'nesting') return [{ x: -0.055, z: -0.055, w: 0.11, h: 0.11 }];
  if (kind === 'ball' || kind === 'treat') return [{ x: -0.024, z: -0.024, w: 0.048, h: 0.048 }];
  if (kind === 'waterBottle')
    return [
      { x: -D.bottle.r, z: -D.bottle.r * 2, w: D.bottle.r * 2, h: D.bottle.r * 2 },
      { x: -0.008, z: 0, w: 0.016, h: D.bottle.tip },
    ];
  if (kind === 'ramp') return [{ x: -D.ramp.w / 2, z: -D.ramp.run / 2, w: D.ramp.w, h: D.ramp.run }];
  if (kind === 'rope') return [{ x: -0.014, z: -0.014, w: 0.028, h: 0.028 }];
  return parts(kind, variant).map(([px, , pz, hx, , hz]) => ({ x: px - hx, z: pz - hz, w: hx * 2, h: hz * 2 }));
}
const ROUND: ReadonlySet<ItemKind> = new Set(['foodBowl', 'ball', 'treat', 'nesting', 'rope']);
const HIGH: ReadonlySet<ItemKind> = new Set(['hammock', 'shelf', 'rope']);

function Thing({ kind, variant, x, z, yaw, cls }: { kind: ItemKind; variant: number; x: number; z: number; yaw: number; cls: string }) {
  const s = Math.sin(yaw) * K,
    c = Math.cos(yaw) * K,
    fp = footprint(kind, variant);
  // The drawing on top stays upright and fits inside the footprint.
  const x0 = Math.min(...fp.map(f => f.x)),
    x1 = Math.max(...fp.map(f => f.x + f.w)),
    z0 = Math.min(...fp.map(f => f.z)),
    z1 = kind === 'waterBottle' ? 0 : Math.max(...fp.map(f => f.z + f.h));
  const u = (x0 + x1) / 2,
    w = (z0 + z1) / 2,
    art = Math.min(128, Math.min(x1 - x0, z1 - z0) * K * 0.92),
    px = sx(z) + (u * Math.sin(yaw) - w * Math.cos(yaw)) * K,
    py = sy(x) + (u * Math.cos(yaw) + w * Math.sin(yaw)) * K;
  return (
    <g class={cls}>
      <g transform={`matrix(${s} ${c} ${-c} ${s} ${sx(z)} ${sy(x)})`}>
        {fp.map((f, i) => (
          <rect
            key={i}
            x={f.x}
            y={f.z}
            width={f.w}
            height={f.h}
            rx={ROUND.has(kind) ? f.w / 2 : 0.008}
            vector-effect="non-scaling-stroke"
          />
        ))}
      </g>
      {art > 30 && (
        <g class="good" transform={`translate(${px - art / 2} ${py - art / 2}) scale(${art / 48})`}>
          <path class="gf" d={ART[KIND_ART[kind]].f} />
          <path class="gs" d={ART[KIND_ART[kind]].s} />
        </g>
      )}
    </g>
  );
}

export function CagePlan({ placing, onPlaced, onStop }: { placing: ItemKind | null; onPlaced(): void; onStop(): void }) {
  const app = useApp(),
    s = app.getState(),
    svg = useRef<SVGSVGElement>(null),
    u = useUnit(svg, W + 2 * PAD, H + 2 * PAD);
  const tall = s.housing.cage === 'tall',
    [up, setUp] = useState(false),
    [pick, setPick] = useState<string | null>(null);
  const [ghost, setGhost] = useState<{ x: number; z: number; yaw: number; ok: boolean } | null>(null),
    [yaw, setYaw] = useState(0);
  const drag = useRef<{ id: string; dx: number; dz: number; moved: boolean } | null>(null);
  const upper = tall && up,
    level = upper ? deckTop : cageFloor(s.housing);
  const here = s.items.filter(i => i.zone === 'cage' && i.kind !== 'treat' && (!tall || i.y > CAGE.y + CAGE.storey - 0.02 === upper));
  const chosen = pick ? (here.find(i => i.id === pick) ?? null) : null;

  const world = (e: PointerEvent) => {
    const [x, y] = drawnAt(svg.current!, W + 2 * PAD, H + 2 * PAD, e);
    return { z: CAGE.z1 - (x - PAD) / K, x: CAGE.x0 + (y - PAD) / K };
  };
  /** The nearest place to the pointer where it fits; null when the cage has no room for it at all. */
  const spot = (kind: ItemKind, x: number, z: number, a: number, it: PlacedItem | null): Spot | null =>
    fitInCage(s, kind, it?.variant ?? 0, { x, y: level, z, yaw: a }, it?.id ?? null);
  const downOn = (e: PointerEvent, it: PlacedItem) => {
    if (placing) return;
    e.stopPropagation();
    svg.current!.setPointerCapture(e.pointerId);
    const p = world(e);
    setPick(it.id);
    drag.current = { id: it.id, dx: it.x - p.x, dz: it.z - p.z, moved: false };
  };
  const move = (e: PointerEvent) => {
    const p = world(e),
      d = drag.current;
    if (d) {
      const it = here.find(i => i.id === d.id),
        x = p.x + d.dx,
        z = p.z + d.dz;
      if (!it || (!d.moved && Math.hypot(x - it.x, z - it.z) < 0.012)) return;
      d.moved = true;
      const at = spot(it.kind, x, z, it.yaw, it);
      setGhost(at ? { ...at, ok: true } : { x, z, yaw: it.yaw, ok: false });
    } else if (placing) {
      const at = spot(placing, p.x, p.z, yaw, null);
      setGhost(at ? { ...at, ok: true } : { x: p.x, z: p.z, yaw, ok: false });
    }
  };
  const noRoom = (kind: ItemKind) => app.toast(`There is no room for the ${KIND_NAME[kind].toLowerCase()}. Put something away first.`);
  const release = (e: PointerEvent) => {
    const p = world(e),
      d = drag.current;
    drag.current = null;
    setGhost(null);
    if (d) {
      const it = here.find(i => i.id === d.id);
      if (!it || !d.moved) return;
      const at = spot(it.kind, p.x + d.dx, p.z + d.dz, it.yaw, it);
      if (!at) noRoom(it.kind);
      else app.run(app.commands.move(it.id, at.x, at.y, at.z, at.yaw));
    } else if (placing) {
      const at = spot(placing, p.x, p.z, yaw, null);
      if (!at) noRoom(placing);
      else if (app.run(app.commands.place(placing, 'cage', at.x, at.y, at.z, at.yaw))) {
        setPick(null);
        onPlaced();
      }
    } else setPick(null);
  };
  const turn = () => {
    if (placing) {
      setYaw((yaw + Math.PI / 4) % (Math.PI * 2));
      return;
    }
    if (!chosen) return;
    const at = turnInCage(s, chosen);
    if (at) app.run(app.commands.move(chosen.id, at.x, at.y, at.z, at.yaw));
    else app.toast('There is no room to turn it here.');
  };
  const fillable = chosen && (chosen.kind === 'foodBowl' || chosen.kind === 'waterBottle');
  const dragged = drag.current?.moved ? here.find(i => i.id === drag.current!.id) : null,
    ghostKind = dragged?.kind ?? placing;
  return (
    <div class="plan">
      <div class="planbar">
        {placing ? (
          <p>
            <b>{KIND_NAME[placing]}.</b> Choose where it should go.
          </p>
        ) : chosen ? (
          <p>
            <b>{KIND_NAME[chosen.kind]}</b>
          </p>
        ) : (
          <p class="quiet">Pick something, or drag it somewhere else.</p>
        )}
        {(placing || (chosen && !ROUND.has(chosen.kind))) && (
          <button class="btn small" onClick={turn}>
            <Icon name="rotate" size={18} />
            Turn
          </button>
        )}
        {fillable && (
          <button class="btn small" onClick={() => app.run(app.commands.refill(chosen.id))}>
            <Icon name="refill" size={18} />
            Fill
          </button>
        )}
        {chosen && !placing && (
          <button
            class="btn small"
            onClick={() => {
              if (app.run(app.commands.store(chosen.id))) setPick(null);
            }}
          >
            <Icon name="box" size={18} />
            Put away
          </button>
        )}
        {placing && (
          <button class="btn small" onClick={onStop}>
            Stop
          </button>
        )}
        {tall && (
          <span class="seg two">
            <button
              aria-pressed={up}
              onClick={() => {
                setUp(true);
                setPick(null);
              }}
            >
              Upstairs
            </button>
            <button
              aria-pressed={!up}
              onClick={() => {
                setUp(false);
                setPick(null);
              }}
            >
              Downstairs
            </button>
          </span>
        )}
      </div>
      <svg
        ref={svg}
        class={placing ? 'placing' : ''}
        viewBox={`${-PAD} ${-PAD} ${W + 2 * PAD} ${H + 2 * PAD}`}
        role="group"
        aria-label="The cage from above"
        onPointerMove={move}
        onPointerUp={release}
        onPointerCancel={() => {
          drag.current = null;
          setGhost(null);
        }}
        onPointerLeave={() => {
          if (!drag.current) setGhost(null);
        }}
      >
        <defs>
          <pattern id="litter" width="58" height="46" patternUnits="userSpaceOnUse">
            <path d="M6 9l11 4M31 5l5 10M46 21l9-5M12 28l5 9M27 33l12-3M50 38l4 6" />
          </pattern>
        </defs>
        <rect class={`tray ${s.housing.bedding}`} x={0} y={0} width={W} height={H} rx={14} />
        {s.housing.bedding !== 'none' && <rect x={6} y={6} width={W - 12} height={H - 12} rx={10} fill="url(#litter)" />}
        {upper && <rect class="deck" x={sx(DECK.z1)} y={0} width={sx(DECK.z0) - sx(DECK.z1)} height={H} rx={10} />}
        <path class="doorgap" d={`M${sx(CAGE.door.z1)} ${H}H${sx(CAGE.door.z0)}`} />
        <text class="doort" x={(sx(CAGE.door.z0) + sx(CAGE.door.z1)) / 2} y={H - 7 * u} text-anchor="middle" style={{ fontSize: `${12.5 * u}px` }}>
          Door
        </text>
        {s.housing.divider && <path class="dividerl" d={`M${sx(DIVIDER_Z)} 0V${H}`} />}
        {/* A finger beside a small thing means it; where things lie close, what is really touched comes first. */}
        {here.map(i => (
          <circle key={i.id} class="hit" cx={sx(i.z)} cy={sy(i.x)} r={22 * u} onPointerDown={e => downOn(e, i)} />
        ))}
        {[...here]
          .sort((a, b) => a.y - b.y)
          .map(i => (
            <g
              key={i.id}
              tabindex={0}
              role="button"
              aria-label={KIND_NAME[i.kind]}
              aria-pressed={i.id === pick}
              onPointerDown={e => downOn(e, i)}
              onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setPick(i.id);
                }
              }}
            >
              <Thing
                kind={i.kind}
                variant={i.variant}
                x={i.x}
                z={i.z}
                yaw={i.yaw}
                cls={`thing ${HIGH.has(i.kind) ? 'high' : ''} ${i.id === pick ? 'on' : ''} ${dragged === i ? 'lift' : ''}`}
              />
            </g>
          ))}
        {ghost && ghostKind && (
          <Thing
            kind={ghostKind}
            variant={dragged?.variant ?? 0}
            x={ghost.x}
            z={ghost.z}
            yaw={ghost.yaw}
            cls={`ghost ${ghost.ok ? '' : 'no'}`}
          />
        )}
      </svg>
      {fillable && (
        <div class="fillrow">
          <span>
            {chosen.kind === 'foodBowl'
              ? `${Math.round(chosen.amount)} g of pellets left`
              : `${Math.round(chosen.amount)} ml of water left`}
          </span>
          <Meter
            v={chosen.amount / (chosen.kind === 'foodBowl' ? BOWL_G : BOTTLE_ML)}
            tone={chosen.amount < 60 ? 'warn' : ''}
            label="How full"
          />
        </div>
      )}
    </div>
  );
}
