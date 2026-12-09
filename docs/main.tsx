import { createRoot } from 'react-dom/client';
import { Button, Heading, Text } from '@mozabes/ygg-ui';
import '@mozabes/ygg-ui/styles';
import './docs.css';

// A placeholder until there is something to document.
function Docs() {
  return (
    <main className="bulb">
      <Heading level={1} display className="bulb-title">
        ygg-bulb
      </Heading>
      <Text size="xLarge" tone="strong">
        A real-time fractal explorer and video renderer on WebGPU.
      </Text>
      <Text size="large" tone="muted">
        Docs are on the way.
      </Text>
      <div className="bulb-actions">
        <Button href="../" variant="primary" size="large" pill>
          Open ygg-bulb
        </Button>
        <Button href="https://github.com/mozabes/mandelbulb" target="_blank" variant="default" size="large" pill>
          GitHub
        </Button>
      </div>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<Docs />);
