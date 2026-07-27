"use client";

import { PLAYER_COLOUR, PLAYER_NAME, pitKey, type PitRef, type Player, type RowName } from "./game-engine";

export const ownerForRow = (row: RowName): Player =>
  row === "A" || row === "B" ? "black" : "white";

/**
 * Phyllotaxis packing: beads spiral outward from the centre of the hole, so a
 * pit with three beads reads differently from one with eleven.
 */
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

export function beadSlots(count: number) {
  const smallLayouts: Record<number, Array<[number, number]>> = {
    1: [[50, 50]],
    2: [
      [35, 48],
      [65, 52],
    ],
    3: [
      [50, 30],
      [34, 64],
      [66, 64],
    ],
    4: [
      [34, 34],
      [66, 34],
      [34, 66],
      [66, 66],
    ],
  };
  const small = smallLayouts[count];
  if (small) {
    return small.map(([x, y], index) => ({
      x,
      y,
      rot: (index * 61) % 360,
    }));
  }

  const spread = Math.max(count, 7);
  return Array.from({ length: count }, (_, index) => {
    const radius = Math.sqrt((index + 0.65) / spread) * 35;
    const angle = index * GOLDEN_ANGLE;
    return {
      x: 50 + radius * Math.cos(angle),
      y: 50 + radius * Math.sin(angle),
      rot: (index * 61) % 360,
    };
  });
}

export const beadSize = (count: number) =>
  count > 10 ? "15%" : count > 6 ? "18%" : count > 4 ? "21%" : "24%";

export type PreviewKind = "path" | "landing" | "capture" | null;

export function Pit({
  pit,
  seeds,
  enabled,
  locked,
  active,
  landing,
  trail,
  preview,
  onSelect,
  onPreview,
  onPreviewEnd,
}: {
  pit: PitRef;
  seeds: number;
  enabled: boolean;
  locked: boolean;
  active: boolean;
  landing: boolean;
  trail: number;
  preview: PreviewKind;
  onSelect: (pit: PitRef) => void;
  onPreview: (pit: PitRef) => void;
  onPreviewEnd: () => void;
}) {
  const owner = ownerForRow(pit.row);
  const key = pitKey(pit);
  const visible = Math.min(seeds, 14);

  const classes = [
    "pit",
    `pit--${owner}`,
    seeds === 0 ? "pit--empty" : "",
    enabled ? "pit--enabled" : "",
    locked ? "pit--locked" : "",
    active ? "pit--active" : "",
    landing ? "pit--landing" : "",
    trail > 0 ? "pit--trail" : "",
    preview ? `pit--preview-${preview}` : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <button
      className={classes}
      style={
        {
          "--trail": trail,
          "--bead-size": beadSize(visible),
        } as React.CSSProperties
      }
      disabled={!enabled}
      onClick={() => onSelect(pit)}
      onPointerEnter={() => onPreview(pit)}
      onPointerLeave={onPreviewEnd}
      onFocus={() => onPreview(pit)}
      onBlur={onPreviewEnd}
      title={key}
      aria-label={`${key}, ${seeds} bead${seeds === 1 ? "" : "s"}${
        enabled ? ", playable" : ""
      }${locked ? ", locked while a hole with two or more beads remains" : ""}`}
      data-testid={`pit-${key}`}
    >
      <span className="bead-bed" aria-hidden="true">
        {beadSlots(visible).map((slot, index) => (
          <i
            key={index}
            style={
              {
                "--x": `${slot.x}%`,
                "--y": `${slot.y}%`,
                "--rot": `${slot.rot}deg`,
              } as React.CSSProperties
            }
          />
        ))}
      </span>
      <span className="bead-count" aria-hidden="true">
        {seeds}
      </span>
      {locked && (
        <span className="pit-lock" aria-hidden="true">
          ×
        </span>
      )}
    </button>
  );
}

export function Basket({
  player,
  count,
}: {
  player: Player;
  count: number;
}) {
  return (
    <div className={`basket basket--${player}`}>
      <div className="basket-head">
        <span className="label">{PLAYER_NAME[player]}</span>
        <b>{count}</b>
      </div>
      <div
        className="basket-trough"
        data-soro-basket={player}
        role="img"
        aria-label={`${PLAYER_NAME[player]} has captured ${count} beads`}
      >
        {count === 0 ? (
          <span className="basket-empty">empty</span>
        ) : (
          <span className="basket-beads" aria-hidden="true">
            {Array.from({ length: Math.min(count, 40) }).map((_, index) => (
              <i key={index} />
            ))}
          </span>
        )}
      </div>
    </div>
  );
}

export function Rail({
  player,
  label,
  sublabel,
  active,
  won,
  hand,
  thinking,
  presence,
}: {
  player: Player;
  label: string;
  sublabel: string;
  active: boolean;
  won: boolean;
  hand: number;
  thinking?: boolean;
  /** Online only: whether the seat is filled and its stream is live. */
  presence?: "empty" | "away" | "here";
}) {
  return (
    <div
      className={`rail rail--${player} ${active ? "rail--active" : ""} ${
        won ? "rail--won" : ""
      }`}
    >
      <span className={`bead-swatch bead-swatch--${player}`} aria-hidden="true" />
      <span className="rail-identity">
        <strong>
          {label}
          {presence && (
            <i
              className={`presence presence--${presence}`}
              title={
                presence === "here"
                  ? "Connected"
                  : presence === "away"
                  ? "Connection lost"
                  : "Seat empty"
              }
            />
          )}
        </strong>
        <span>{sublabel}</span>
      </span>
      {won ? (
        <span className="rail-state rail-state--won">Winner</span>
      ) : thinking ? (
        <span className="rail-state rail-state--think">Thinking</span>
      ) : hand > 0 ? (
        <span className="rail-state rail-state--hand">{hand} in hand</span>
      ) : active ? (
        <span className="rail-state rail-state--move">
          {PLAYER_NAME[player]}&apos;s move
        </span>
      ) : (
        <span className="rail-state rail-state--wait">Waiting</span>
      )}
    </div>
  );
}

export function BeadSwatch({ player }: { player: Player }) {
  return (
    <span
      className={`bead-swatch bead-swatch--${player}`}
      aria-label={PLAYER_COLOUR[player]}
    />
  );
}
