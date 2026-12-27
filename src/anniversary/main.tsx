import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { MotionConfig } from 'framer-motion';
import './anniversary.css';
import AnniversaryApp from './AnniversaryApp';

const container = document.getElementById('love-root');
if (container) {
  createRoot(container).render(
    <StrictMode>
      <MotionConfig reducedMotion="user">
        <AnniversaryApp />
      </MotionConfig>
    </StrictMode>
  );
}
