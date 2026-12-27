// Application router wrapped with persistent StudioProvider and MusicProvider.
import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { StudioProvider } from './context/StudioContext';
import { MusicProvider } from './context/MusicContext';
import { AppShell } from './layout/AppShell';
import { DashboardPage } from './components/dashboard/DashboardPage';
import { VocabArenaPage } from './components/vocab/VocabArenaPage';
import { SpeakingStudioPage } from './components/speaking/SpeakingStudioPage';
import { MusicPage } from './components/music/MusicPage';

export const App: React.FC = () => {
  return (
    <StudioProvider>
      <MusicProvider>
        <BrowserRouter>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="/" element={<DashboardPage />} />
              <Route path="/vocab" element={<VocabArenaPage />} />
              <Route path="/speaking" element={<SpeakingStudioPage />} />
              <Route path="/music" element={<MusicPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </MusicProvider>
    </StudioProvider>
  );
};

export default App;
