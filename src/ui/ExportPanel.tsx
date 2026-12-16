import { useState } from 'react';
import { Button, Card, Code, FormRow, NumberInput, Progress, Select, Stack, Text } from '@mozabes/ygg-ui';
import type { RENDER_PRESETS } from '../exportVideo.js';
import styles from './ui.module.css';

export interface ExportSettings {
  resolution: keyof typeof RENDER_PRESETS;
  duration:   number;
  fps:        number;
  samples:    number;
  turns:      number;
}

/** Renders and saves the video, reporting each frame. */
export type RunExport = (settings: ExportSettings, onFrame: (frame: number, total: number) => void) => Promise<void>;

export function ExportPanel({ onExport, onClose }: { onExport: RunExport; onClose: () => void }) {
  const [s, setS] = useState<ExportSettings>({ resolution: '1080p', duration: 10, fps: 30, samples: 128, turns: 1 });
  const [progress, setProgress] = useState<{ frame: number; total: number } | null>(null);
  const [error, setError] = useState('');
  const patch = (p: Partial<ExportSettings>) => setS(prev => ({ ...prev, ...p }));

  const run = async () => {
    setError('');
    setProgress({ frame: 0, total: 1 });
    try {
      await onExport(s, (frame, total) => setProgress({ frame: frame + 1, total }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setProgress(null);
    }
  };

  return (
    <Card className={styles.export} header="Export video">
      <Stack gap="medium">
        <Select label="Resolution" value={s.resolution}
                onChange={e => patch({ resolution: e.target.value as ExportSettings['resolution'] })}>
          <option value="720p">1280×720 (720p)</option>
          <option value="1080p">1920×1080 (1080p)</option>
          <option value="4K">3840×2160 (4K)</option>
        </Select>
        <FormRow minFieldWidth="7rem">
          <NumberInput label="Seconds" min={1} max={120} value={s.duration} onChange={duration => patch({ duration })} />
          <Select label="FPS" value={s.fps} onChange={e => patch({ fps: Number(e.target.value) })}>
            <option value={24}>24</option>
            <option value={30}>30</option>
            <option value={60}>60</option>
          </Select>
        </FormRow>
        <FormRow minFieldWidth="7rem">
          <NumberInput label="Samples per frame" min={1} max={4096} value={s.samples} onChange={samples => patch({ samples })} />
          <NumberInput label="Orbit turns" min={0} max={10} step={0.5} value={s.turns} onChange={turns => patch({ turns })} />
        </FormRow>

        {progress && (
          <Progress label="Rendering" value={progress.frame} max={progress.total}
                    valueLabel={`Frame ${progress.frame} of ${progress.total}`} />
        )}
        {error && <Text size="small" tone="danger" role="alert">{error}</Text>}

        <Stack direction="row" gap="small">
          <Button variant="primary" loading={progress !== null} onClick={run}>Render and save</Button>
          <Button onClick={onClose}>Close</Button>
        </Stack>
        <Text size="small" tone="muted">
          Saves a .webm. For an .mp4: <Code>ffmpeg -i file.webm output.mp4</Code>
        </Text>
      </Stack>
    </Card>
  );
}
