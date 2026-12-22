import React, { useEffect, useState } from 'react';
import { Check, Pipette } from 'lucide-react';
import { HEX_REGEX } from '../lib/validation';

interface ColorPanelProps {
  label: string;
  value: string;
  presets: string[];
  onChange: (hex: string) => void;
}

function isLightHex(hex: string): boolean {
  if (!HEX_REGEX.test(hex)) return false;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 180;
}

export function ColorPanel({ label, value, presets, onChange }: ColorPanelProps) {
  const safeHex = HEX_REGEX.test(value) ? value.toUpperCase() : '#FFFFFF';
  const [hexDraft, setHexDraft] = useState(safeHex);

  useEffect(() => {
    setHexDraft(safeHex);
  }, [safeHex]);

  const handleDraftChange = (raw: string) => {
    const cleaned = raw.startsWith('#') ? raw : `#${raw}`;
    setHexDraft(cleaned.toUpperCase().slice(0, 7));
    if (HEX_REGEX.test(cleaned)) {
      onChange(cleaned.toUpperCase());
    }
  };

  const handleBlur = () => {
    if (!HEX_REGEX.test(hexDraft)) {
      setHexDraft(safeHex);
    }
  };

  return (
    <div className="space-y-2.5 p-3 rounded-xl bg-slate-50/80 border border-slate-200/80">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-800">{label}</span>
        <div className="flex items-center gap-1.5">
          <label
            title={`Pick custom ${label.toLowerCase()}`}
            className="relative w-7 h-7 rounded-lg border border-slate-300 overflow-hidden flex items-center justify-center cursor-pointer hover:ring-2 hover:ring-blue-200 transition-all shrink-0"
            style={{ backgroundColor: safeHex }}
          >
            <Pipette
              className={`w-3.5 h-3.5 pointer-events-none ${
                isLightHex(safeHex) ? 'text-slate-900' : 'text-white'
              }`}
            />
            <input
              type="color"
              aria-label={`Open color panel for ${label}`}
              value={safeHex}
              onChange={(e) => onChange(e.target.value.toUpperCase())}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            />
          </label>
          <input
            type="text"
            aria-label={`${label} hex value`}
            value={hexDraft}
            onChange={(e) => handleDraftChange(e.target.value)}
            onBlur={handleBlur}
            className="w-[78px] px-2 py-1 text-xs font-mono tabular-nums uppercase border border-slate-200 rounded-md bg-white text-slate-900 text-center"
          />
        </div>
      </div>

      <div className="flex items-center gap-1.5 flex-wrap">
        {presets.map((hex) => {
          const upper = hex.toUpperCase();
          const selected = safeHex === upper;
          return (
            <button
              key={upper}
              type="button"
              title={upper}
              aria-label={`Select ${label} ${upper}`}
              onClick={() => onChange(upper)}
              className={`w-6 h-6 rounded-full border flex items-center justify-center cursor-pointer transition-transform hover:scale-110 ${
                selected ? 'border-blue-600 ring-2 ring-blue-200' : 'border-slate-300/80'
              }`}
              style={{ backgroundColor: upper }}
            >
              {selected && (
                <Check className={`w-3 h-3 ${isLightHex(upper) ? 'text-slate-900' : 'text-white'}`} />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
