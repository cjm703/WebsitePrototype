import { useState } from "react";
import { Play, Plus } from "lucide-react";
import type { ArcadeProduct } from "./arcade-model";
import { getVariantById } from "../lib/sound-synth";
import { CUSTOM_PRESETS, defaultCustomParams, type CustomSoundParams, type SoundSlot } from "../lib/sound-definition";
import { MAX_CUSTOM_SOUNDS, normalizeCustomSound, normalizeSoundSettings, SOUND_CHOICES, SOUND_EVENTS, SOUND_NUMBERS, SOUND_SLOTS,
  type SoundChoice, type SoundNumber, type SoundSettings,
} from "./customization-model";
import { previewCustomSound, previewSoundChoice } from "./customization-sounds";
import { Action, ModalFrame, Panel } from "./ui";
import { FilterSelect } from "./workspace";

type EditSound = { slot: SoundSlot; sound?: CustomSoundParams };

export function SoundPreferences({ value, change, arcadeSounds = [] }: {
  value: SoundSettings; change: (value: SoundSettings) => void; arcadeSounds?: Extract<ArcadeProduct, { type: "Sounds" }>[];
}) {
  const [editor, setEditor] = useState<EditSound | null>(null);
  const [previewError, setPreviewError] = useState("");
  return <>
    <Panel title="Sound effects" className="wp-sound-settings">
      <div className="wp-sound-level">
        <label className="wp-workspace-toggle"><input type="checkbox" checked={value.enabled} onChange={event => change({ ...value, enabled: event.target.checked })}/>Enable sounds</label>
        <label className="wp-sound-range"><span>Volume · {Math.round(value.volume * 100)}%</span><input type="range" aria-label="Sound volume"
          min="0" max="100" value={Math.round(value.volume * 100)} onChange={event => change({ ...value, volume: event.target.valueAsNumber / 100 })}/></label>
      </div>
      {SOUND_SLOTS.map(slot => {
        const { label, options } = SOUND_EVENTS[slot];
        const selected = value.selected[slot];
        const custom = value.custom.filter(sound => sound.slot === slot);
        const editing = custom.find(sound => sound.id === selected);
        const choices = [
          ...options.map(id => ({ value: id, label: getVariantById(id)?.name ?? id })),
          ...arcadeSounds.filter(sound => sound.slot === slot).map(sound => ({ value: sound.sound, label: sound.name })),
          ...custom.map(sound => ({ value: sound.id, label: sound.name })),
        ];
        return <div key={slot} className="wp-sound-slot">
          <FilterSelect label={label} value={selected} options={choices} onChange={id => {
            setPreviewError("");
            change({ ...value, selected: { ...value.selected, [slot]: id } });
          }}/>
          <div className="wp-compact-actions">
            <Action secondary disabled={selected.endsWith("-none") || value.volume === 0} aria-label={`Preview ${label.toLowerCase()}`} onClick={() => {
              setPreviewError(previewSoundChoice(value, slot) ? "" : "Could not play a sound in this browser.");
            }}><Play size={14} aria-hidden="true"/>Preview</Action>
            {selected !== options[0] && <Action secondary onClick={() => change({ ...value, selected: { ...value.selected, [slot]: options[0] } })}>Reset sound</Action>}
            {editing && <Action secondary onClick={() => setEditor({ slot, sound: editing })}>Edit sound</Action>}
            <Action secondary disabled={value.custom.length >= MAX_CUSTOM_SOUNDS} aria-label={`Create sound for ${label.toLowerCase()}`} onClick={() => setEditor({ slot })}>
              <Plus size={14} aria-hidden="true"/>Create sound
            </Action>
          </div>
        </div>;
      })}
      {previewError && <p className="wp-form-error" role="status">{previewError}</p>}
      {value.custom.length >= MAX_CUSTOM_SOUNDS && <p className="wp-help">You have saved {MAX_CUSTOM_SOUNDS} sounds.</p>}
    </Panel>
    {editor && <SoundEditor edit={editor} volume={value.volume} close={() => setEditor(null)} save={sound => {
      const custom = editor.sound ? value.custom.map(row => row.id === sound.id ? sound : row) : [...value.custom, sound];
      change({ ...value, custom, selected: { ...value.selected, [sound.slot]: sound.id } });
      setEditor(null);
    }} remove={editor.sound ? () => {
      change(normalizeSoundSettings({ ...value, custom: value.custom.filter(sound => sound.id !== editor.sound?.id) }));
      setEditor(null);
    } : undefined}/>}
  </>;
}

const simpleNumbers: SoundNumber[] = ["startFreq", "endFreq", "duration", "volume", "noteCount", "noteSpacing"];
const advancedNumbers = (Object.keys(SOUND_NUMBERS) as SoundNumber[]).filter(key => !simpleNumbers.includes(key));
const advancedChoices = (Object.keys(SOUND_CHOICES) as SoundChoice[]).filter(key => key !== "waveform");

function SoundEditor({ edit, volume, close, save, remove }: {
  edit: EditSound; volume: number; close: () => void; save: (sound: CustomSoundParams) => void; remove?: () => void;
}) {
  const { slot, sound } = edit;
  const [draft, setDraft] = useState<CustomSoundParams>(() => sound ?? {
    ...defaultCustomParams(slot), id: `wp4-sound-${crypto.randomUUID()}`, name: "",
  });
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState(false);
  const change = <Key extends keyof CustomSoundParams,>(key: Key, value: CustomSoundParams[Key]) => setDraft(current => ({ ...current, [key]: value }));
  const numberControl = (key: SoundNumber) => {
    const [label, min, max, step] = SOUND_NUMBERS[key];
    return <label className="wp-sound-range" key={key}><span>{label} · {draft[key]}</span>
      <input aria-label={label} type="range" min={min} max={max} step={step} value={draft[key]} onChange={event => change(key, event.target.valueAsNumber)}/>
    </label>;
  };
  const choiceControl = (key: SoundChoice) => {
    const [label, options] = SOUND_CHOICES[key];
    return <label className="wp-field" key={key}><span>{label}</span>
      <select value={draft[key]} onChange={event => change(key, event.target.value as CustomSoundParams[typeof key])}>
        {options.map(option => <option key={option} value={option}>{option.charAt(0).toUpperCase() + option.slice(1)}</option>)}
      </select>
    </label>;
  };
  return <ModalFrame title={sound ? "Edit sound" : "Create sound"} close={close} className="wp-sound-dialog">
    <form onSubmit={event => {
      event.preventDefault();
      const valid = normalizeCustomSound(draft);
      if (valid) save(valid);
      else setError("Enter a name for the sound.");
    }}>
      <div className="wp-form-grid">
        <label className="wp-field wide"><span>Sound name</span><input value={draft.name} maxLength={60} required onChange={event => change("name", event.target.value)}/></label>
        <label className="wp-field"><span>Starting preset</span><select defaultValue="" onChange={event => {
          const preset = CUSTOM_PRESETS.find(preset => preset.label === event.target.value);
          if (preset) setDraft(current => ({ ...defaultCustomParams(slot), ...preset.apply, id: current.id, name: current.name, slot }));
          event.currentTarget.value = "";
        }}><option value="">Choose a preset</option>{CUSTOM_PRESETS.map(preset => <option key={preset.label}>{preset.label}</option>)}</select></label>
        {choiceControl("waveform")}{simpleNumbers.map(numberControl)}
        <details className="wp-sound-advanced wide"><summary>Advanced sound settings</summary>
          <div>{advancedChoices.map(choiceControl)}{advancedNumbers.map(numberControl)}
            <label className="wp-workspace-toggle"><input type="checkbox" checked={draft.echo} onChange={event => change("echo", event.target.checked)}/>Echo</label>
            <label className="wp-workspace-toggle"><input type="checkbox" checked={draft.limiter} onChange={event => change("limiter", event.target.checked)}/>Limiter</label>
          </div>
        </details>
        {error && <p className="wp-form-error wide" role="alert">{error}</p>}
      </div>
      <div className="wp-form-actions">
        {remove && <button className="wp-text-button danger" type="button" onClick={() => { if (confirm) remove(); else setConfirm(true); }}>
          {confirm ? "Confirm removal" : "Remove sound"}
        </button>}
        <div className="wp-action-spacer"/>
        <Action secondary disabled={volume === 0} onClick={() => {
          const preview = normalizeCustomSound({ ...draft, name: "Preview" });
          setError(preview && previewCustomSound(preview, volume) ? "" : "Could not play a sound in this browser.");
        }}><Play size={14} aria-hidden="true"/>Preview</Action>
        <Action type="submit">Save and use</Action>
      </div>
    </form>
  </ModalFrame>;
}
