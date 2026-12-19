import { Compass, Mountain, Scan } from 'lucide-react';
import { globeDefaults } from '../lib/atlas/state.mjs';

type Globe = typeof globeDefaults;

export function GlobeControls({
  value,
  change,
  perspective,
}: {
  value: Globe;
  change: (settings: Globe) => void;
  perspective: () => void;
}) {
  return (
    <div className="globe-controls" role="group" aria-label="Globe controls">
      <div className="globe-tools">
        <button
          type="button"
          aria-pressed={value.terrain}
          onClick={() => change({ ...value, terrain: !value.terrain })}
        >
          <Mountain size={16} />
          3D terrain
        </button>
        <button type="button" title="Inspect the selected region in 3D" onClick={perspective}>
          <Scan size={16} />
          Perspective
        </button>
      </div>
      <label>
        <span>
          Vertical relief <strong>{value.terrain ? value.exaggeration + '×' : 'Off'}</strong>
        </span>
        <input
          type="range"
          aria-label="Vertical exaggeration"
          min={1}
          max={30}
          value={value.exaggeration}
          disabled={!value.terrain}
          onChange={(e) => change({ ...value, exaggeration: +e.target.value })}
        />
      </label>
      <label>
        <span>
          Tilt <strong>{value.tilt}°</strong>
        </span>
        <input
          type="range"
          aria-label="Camera tilt"
          min={0}
          max={70}
          value={value.tilt}
          onChange={(e) => change({ ...value, tilt: +e.target.value })}
        />
      </label>
      <label>
        <span>
          Heading <strong>{(360 + value.bearing) % 360}°</strong>
        </span>
        <input
          type="range"
          aria-label="Camera heading"
          min={-180}
          max={180}
          value={value.bearing}
          onChange={(e) => change({ ...value, bearing: +e.target.value })}
        />
      </label>
      <button
        type="button"
        title="North up, looking straight down"
        aria-label="Reset camera angles"
        onClick={() => change({ ...value, tilt: 0, bearing: 0 })}
      >
        <Compass size={17} />
      </button>
    </div>
  );
}
